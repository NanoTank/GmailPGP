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
context = create(None)
try:
    for source in sorted((Path(__file__).resolve().parents[1] / "extension").glob("*.js")):
        script = make_string(source.read_bytes())
        try:
            if not check(context, script, None, 1, None):
                sys.exit("Invalid JavaScript: " + source.name)
            print("Parsed " + source.name)
        finally:
            release_string(script)
finally:
    release(context)
