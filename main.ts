// reverse-lines
//
// Reads a plain UTF-8 text file and writes its lines to stdout in
// reverse order. Run with Node 22: node main.ts <input-file>
//
// Line semantics (decided from the bounty brief):
//   - Lines are separated by LF (U+000A) only. A CR (U+000D) is an
//     ordinary character inside a line and is preserved exactly,
//     so CRLF input keeps its CR at the end of each reversed line.
//   - A file that ends with LF does NOT gain an extra empty line
//     after that final LF; the LF terminates the last line.
//   - A final line without a trailing LF is still a line, and the
//     output terminates it with an LF like every other line.
//   - A file containing a single LF is one empty line, so the
//     output is a single LF.
//   - Empty lines in the middle or at the end are real lines and
//     are preserved in their reversed positions.
//   - Every line is emitted with exactly the same characters it
//     had in the input: Unicode, emoji, spaces and tabs included.
//   - Empty input produces empty output (no newline at all).
//   - Every output line is separated by a single LF, and the last
//     output line is followed by a final LF.
//
// Performance shape: the whole input (at most 64 MiB / 1,000,000
// lines) is read once, line boundaries are gathered first, the
// reversed output is assembled into one pre-sized buffer, and
// stdout gets a single write. No per-line writes, no unshift.

import { readFileSync } from "node:fs";

const inputPath = process.argv[2];

if (inputPath === undefined) {
  process.stderr.write("usage: node main.ts <input-file>\n");
  process.exitCode = 1;
} else {
  const data = readFileSync(inputPath);
  process.stdout.write(reverseLines(data));
}

// Build the reversed output as a single Buffer.
//
// Working on bytes instead of a decoded string keeps every line
// byte-for-byte identical to the input: multi-byte UTF-8 sequences
// (accents, CJK, emoji) never contain the byte 0x0A, so scanning for
// LF bytes can never split a character, and CR bytes, spaces and
// tabs pass through untouched. It also avoids decoding and
// re-encoding up to 64 MiB of text.
function reverseLines(data) {
  if (data.length === 0) {
    return Buffer.alloc(0); // Empty input: empty output.
  }

  // Gather the start offset of every line first. indexOf on a
  // Buffer scans in native code, which keeps a 1,000,000-line file
  // (including the pathological almost-all-empty-lines case) fast.
  // A line runs from its start up to, but not including, the LF
  // that terminates it, which is exactly one byte before the next
  // line's start.
  const starts = [0];
  for (;;) {
    const lf = data.indexOf(0x0a, starts[starts.length - 1]);
    if (lf === -1) {
      break;
    }
    starts.push(lf + 1);
  }

  // If the file ends with LF, the scan above recorded one start
  // past the end of the data; that is not an extra empty line, so
  // drop it. The last real line then ends one byte before EOF.
  // Otherwise the final line has no terminating LF in the input
  // and runs to EOF; the output still terminates it with an LF.
  // A file that is a single LF keeps starts = [0]: one empty line.
  // A trailing empty line such as "a\n\n" keeps its start at the
  // second LF, so it is preserved as the first output line.
  const endsWithLf = data[data.length - 1] === 0x0a;
  if (endsWithLf) {
    starts.pop();
  }
  const lastLineEnd = endsWithLf ? data.length - 1 : data.length;

  // The output holds every input byte exactly once, except that a
  // missing final LF is added: when the input already ends with
  // LF, each line plus its LF partitions the input, so the output
  // is the same size; otherwise it is one byte larger. Pre-sizing
  // one buffer and copying each line into place avoids building
  // millions of small pieces, and the caller writes it in one go.
  const out = Buffer.alloc(endsWithLf ? data.length : data.length + 1);
  let offset = 0;
  for (let i = starts.length - 1; i >= 0; i--) {
    const start = starts[i];
    const end = i === starts.length - 1 ? lastLineEnd : starts[i + 1] - 1;
    if (end > start) {
      data.copy(out, offset, start, end);
      offset += end - start;
    }
    out[offset] = 0x0a;
    offset += 1;
  }
  return out;
}
