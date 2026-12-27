package host

import (
	"bytes"
	"sync"
)

const (
	logLines = 500
	// A line without an end is cut here, so a broken program cannot fill the memory.
	maxLine = 16 * 1024
)

// logBook keeps the last lines of the server and of the app, already redacted.
type logBook struct {
	mu    sync.Mutex
	lines []string
}

func (l *logBook) add(line string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = append(l.lines, line)
	if extra := len(l.lines) - logLines; extra > 0 {
		l.lines = append([]string(nil), l.lines[extra:]...)
	}
}

func (l *logBook) all() []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]string{}, l.lines...)
}

// lineWriter splits what the server prints into lines and redacts each one.
// Only one goroutine writes to it (os/exec with one writer for both streams).
type lineWriter struct {
	log     *logBook
	token   string
	pending []byte
}

func (w *lineWriter) Write(chunk []byte) (int, error) {
	w.pending = append(w.pending, chunk...)
	for {
		end := bytes.IndexByte(w.pending, '\n')
		if end < 0 {
			break
		}
		w.emit(w.pending[:end])
		w.pending = w.pending[end+1:]
	}
	if len(w.pending) > maxLine {
		w.flush()
	}
	return len(chunk), nil
}

// flush writes the last line, which may have no line end.
func (w *lineWriter) flush() {
	if len(w.pending) > 0 {
		w.emit(w.pending)
		w.pending = nil
	}
}

func (w *lineWriter) emit(line []byte) {
	w.log.add(Redact(string(bytes.ToValidUTF8(line, []byte("�"))), w.token))
}
