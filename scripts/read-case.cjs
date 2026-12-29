"use strict";
const fs = require("node:fs");
const MAX_FILE_BYTES = 8 * 1024 * 1024 + 8192;
function readCaseFile(file) {
  try {
    // Use a bounded read rather than loading an arbitrarily large file or device.
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile()) throw Error("Choose a regular case file.");
      if (stat.size > MAX_FILE_BYTES) throw Error("Case file is too large.");
      const bytes = Buffer.alloc(stat.size + 1);
      let len = 0;
      while (len < bytes.length) {
        const n = fs.readSync(fd, bytes, len, bytes.length - len, null);
        if (!n) break;
        len += n;
      }
      if (len !== stat.size) throw Error("Case file changed during reading; try again.");
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, len));
    } finally { fs.closeSync(fd); }
  } catch (err) { throw Error("Could not read case file: " + err.message); }
}
module.exports = { readCaseFile };
