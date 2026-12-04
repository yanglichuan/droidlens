//go:build !darwin

package scanner

import "os"

func fileBirthTime(info os.FileInfo) int64 {
	return info.ModTime().Unix()
}
