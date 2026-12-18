//go:build unix

package sbserver

import (
	"os"
	"syscall"
)

func singleDAVLink(_ *os.File, info os.FileInfo) bool {
	st, ok := info.Sys().(*syscall.Stat_t)
	return ok && st.Nlink == 1
}
