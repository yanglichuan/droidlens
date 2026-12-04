//go:build darwin

package scanner

import (
	"os"
	"syscall"
)

func fileBirthTime(info os.FileInfo) int64 {
	if stat, ok := info.Sys().(*syscall.Stat_t); ok && stat != nil && stat.Birthtimespec.Sec > 0 {
		return stat.Birthtimespec.Sec
	}
	return info.ModTime().Unix()
}
