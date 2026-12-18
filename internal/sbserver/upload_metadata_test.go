package sbserver

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestPutObjectMetadataRecovery(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := NewHTTPHandler(store, "127.0.0.1:0", SHA256Bytes([]byte(t.Name())), nil)
	t.Cleanup(func() { h.(*managedHTTPHandler).stop(); _ = store.diagnostics.flush() })
	ts := httptest.NewServer(h)
	defer ts.Close()
	request := func(method, url string, body []byte, headers map[string]string) *http.Response {
		return doReq(t, ts.Client(), method, url, t.Name(), body, headers)
	}
	sessions := ts.URL + "/api/v1/sessions"
	b := expectStatus(t, request("POST", sessions, []byte(`{"device_id":"dev1","profile_id":"default","base_generation":null}`), nil), http.StatusCreated)
	var cr struct {
		Session SessionMeta `json:"session"`
	}
	if err := json.Unmarshal(b, &cr); err != nil {
		t.Fatal(err)
	}
	id := cr.Session.ID
	payload := []byte("durable object")
	hash := SHA256Bytes(payload)
	url := sessions + "/" + id + "/objects/" + hash
	headers := map[string]string{"Upload-Length": strconv.Itoa(len(payload))}
	// Reserve a metadata filename with a directory. nextVersion skips directories,
	// but writeImmutableJSON must refuse to overwrite one, even when run as admin.
	failWrite := func(offset uint64, body []byte) {
		t.Helper()
		dir := store.sessionMetaDir(id)
		n, err := nextVersion(dir)
		if err != nil {
			t.Fatal(err)
		}
		blocker := filepath.Join(dir, fmt.Sprintf("%020d.json", n+offset))
		if err := os.Mkdir(blocker, 0700); err != nil {
			t.Fatal(err)
		}
		reply := expectStatus(t, request("PUT", url, body, headers), http.StatusInternalServerError)
		if strings.Contains(string(reply), `"complete":true`) {
			t.Fatal("reported completion on failed metadata write")
		}
		if err := os.Remove(blocker); err != nil {
			t.Fatal(err)
		}
	}
	failWrite(0, payload)
	if _, err := os.Stat(store.readyPath(id, hash)); !os.IsNotExist(err) {
		t.Fatal("ready file created before contract persisted")
	}
	failWrite(1, payload)
	ready := store.readyPath(id, hash)
	original, err := os.Stat(ready)
	if err != nil {
		t.Fatal(err)
	}
	failWrite(1, nil)
	head := request("HEAD", url, nil, nil)
	expectStatus(t, head, 200)
	if head.Header.Get("Upload-Complete") != "0" {
		t.Fatal("completion visible before commit")
	}
	expectStatus(t, request("POST", sessions+"/"+id+"/verify", nil, nil), 409)
	expectStatus(t, request("PUT", url, nil, map[string]string{"Upload-Length": "1"}), 409)
	// A retry with only the declared length must reuse the verified file.
	reply := expectStatus(t, request("PUT", url, nil, headers), 200)
	if !strings.Contains(string(reply), `"complete":true`) {
		t.Fatal("retry did not complete")
	}
	current, err := os.Stat(ready)
	if err != nil || !os.SameFile(original, current) {
		t.Fatal("ready object replaced")
	}
	head = request("HEAD", url, nil, nil)
	expectStatus(t, head, 200)
	if head.Header.Get("Upload-Complete") != "1" {
		t.Fatal("completion not persisted")
	}
	expectStatus(t, request("POST", sessions+"/"+id+"/verify", nil, nil), 200)
}
