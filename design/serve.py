"""Servidor estático sem cache para o catálogo: python design/serve.py [porta]"""
import http.server, os, sys
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "catalogo"))
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 5180), H).serve_forever()
