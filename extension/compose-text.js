/* Text comparisons only. GnuPG determines whether an inserted block is signed. */
globalThis.PGPComposeText = (() => {
  const normalized = value => value.replace(/\r\n/g, "\n");
  const trimLineEnds = value => value.replace(/[ \t]+(?=\n|$)/g, "");
  const canonical = value => trimLineEnds(normalized(value)).replace(/\n$/, "");
  function comparableArmor(value) {
    const block = normalized(value).replace(/\n+$/, "");
    const header = block.indexOf("\n\n");
    const signature = block.lastIndexOf("\n-----BEGIN PGP SIGNATURE-----\n");
    if (header < 0 || signature < header + 2) return block;
    return block.slice(0, header + 2) + trimLineEnds(block.slice(header + 2, signature)) + block.slice(signature);
  }
  function metrics(value, characters) {
    const crlf = (value.match(/\r\n/g) ?? []).length;
    const lf = (value.match(/\n/g) ?? []).length - crlf;
    const cr = (value.match(/\r/g) ?? []).length - crlf;
    return {
      characters, utf8Bytes: new TextEncoder().encode(value).length,
      lines: value ? crlf + lf + cr + 1 : 0, crlf, lf, cr,
      trailingNewlines: (value.replace(/\r\n?/g, "\n").match(/\n+$/)?.[0] ?? "").length,
      nbsp: (value.match(/\u00a0/g) ?? []).length,
    };
  }
  function category(character) {
    if (character === undefined) return "END";
    return ({" ": "SPACE", "\t": "TAB", "\r": "CR", "\n": "LF", "\u00a0": "NBSP"})[character] ??
      (/\s/u.test(character) ? "OTHER_WHITESPACE" : "NON_WHITESPACE");
  }
  function difference(expected, actual) {
    const left = Array.from(expected);
    const right = Array.from(actual);
    let offset = 0;
    while (offset < left.length && left[offset] === right[offset]) ++offset;
    return {
      expected: metrics(expected, left.length),
      actual: metrics(actual, right.length),
      firstDifference: left.length === offset && right.length === offset ? null : {
        position: offset + 1, expected: category(left[offset]), actual: category(right[offset]),
      },
    };
  }
  return {normalized, canonical, comparableArmor, difference};
})();
