let _io = null;

export function setIo(io) {
  _io = io;
}

export function getIo() {
  return _io;
}

export function emitEvent(event, payload) {
  if (!_io) return;
  try {
    _io.emit(event, { ...payload, ts: new Date().toISOString() });
  } catch {
    // non-fatal
  }
}
