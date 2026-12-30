//go:build unix

package system

import (
	"errors"
	"io"
	"io/fs"
	"os"
	"syscall"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
)

// Lock takes the lock file until the result is closed or the app ends, however it ends. Nil
// without an error: another instance of the app holds it.
func Lock(path string) (io.Closer, error) {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	// Children do not get the file (close-on-exec), so they cannot hold the lock.
	err = syscall.Flock(int(file.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
	if err == nil {
		return file, nil
	}
	file.Close()
	if errors.Is(err, syscall.EWOULDBLOCK) {
		return nil, nil
	}
	return nil, err
}

func setLoginFile(path, content string, enabled bool) error {
	if enabled {
		return host.WritePrivate(path, []byte(content))
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
