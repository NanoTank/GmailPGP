"""Parse sources offline with JavaScriptCore if the system library is installed."""
import ctypes
import ctypes.util
from pathlib import Path
import sys

library = ctypes.util.find_library("javascriptcoregtk-6.0")
if not library:
    sys.exit("Install JavaScriptCoreGTK 6.0 or use node --check on the extension scripts.")
jsc = ctypes.CDLL(library)


def bind(name, result, *args):
    function = getattr(jsc, name)
    function.restype = result
    function.argtypes = args
    return function


ptr = ctypes.c_void_p
create = bind("JSGlobalContextCreate", ptr, ptr)
release = bind("JSGlobalContextRelease", None, ptr)
make_string = bind("JSStringCreateWithUTF8CString", ptr, ctypes.c_char_p)
release_string = bind("JSStringRelease", None, ptr)
check = bind("JSCheckScriptSyntax", ctypes.c_bool, ptr, ptr, ptr, ctypes.c_int, ctypes.POINTER(ptr))
evaluate = bind("JSEvaluateScript", ptr, ptr, ptr, ptr, ptr, ctypes.c_int, ctypes.POINTER(ptr))
as_string = bind("JSValueToStringCopy", ptr, ptr, ptr, ctypes.POINTER(ptr))
extract = bind("JSStringGetUTF8CString", ctypes.c_size_t, ptr, ctypes.c_void_p, ctypes.c_size_t)
context = create(None)
root = Path(__file__).resolve().parents[1]

try:
    for source in sorted([*(root / "extension").glob("*.js"), *(root / "tests").glob("*.js")]):
        script = make_string(source.read_bytes())
        try:
            if not check(context, script, None, 1, None):
                sys.exit("Invalid JavaScript: " + source.name)
            print("Parsed " + source.name)
        finally:
            release_string(script)
    def run(contents):
        script = make_string(contents)
        try:
            exception = ptr()
            result = evaluate(context, script, None, None, 1, ctypes.byref(exception))
            if exception.value:
                details = as_string(context, exception, None)
                try:
                    output = ctypes.create_string_buffer(256)
                    extract(details, output, len(output))
                    sys.exit("JavaScript fixture failed: " + output.value.decode())
                finally:
                    release_string(details)
            return result
        finally:
            release_string(script)

    for name in ("tests/background-fixture.js", "extension/api.js", "extension/background.js",
                 "tests/background-assertions.js"):
        run((root / name).read_bytes())
    outcome = as_string(context, run(b"fixtureOutcome"), None)
    try:
        buffer = ctypes.create_string_buffer(256)
        extract(outcome, buffer, len(buffer))
        if buffer.value != b"passed":
            sys.exit("Background fixture failed: " + buffer.value.decode())
        print("Background routing and privacy fixture passed")
    finally:
        release_string(outcome)
    run(b"globalThis.TextEncoder = class { encode(value) { return {length: encodeURIComponent(value).replace(/%[A-F0-9]{2}/g, 'x').length}; } };")
    for name in ("extension/compose-text.js", "tests/compose-text-assertions.js"):
        run((root / name).read_bytes())
    print("Compose text regression checks passed")
finally:
    release(context)
