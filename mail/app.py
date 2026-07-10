"""Contact-form mail endpoint. Stdlib only — no dependencies.

POST /api/contact  {name, email, company, phone, message}
Sends the request to CONTACT_EMAIL and a confirmation to the submitter.
"""
import json
import os
import re
import smtplib
import time
from email.message import EmailMessage
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

def _load_env_file():
    """Docker injects env vars itself; this covers bare `python app.py` runs."""
    for p in (os.path.join(os.path.dirname(__file__), "..", ".env"), ".env"):
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        k, _, v = line.partition("=")
                        # .env wins over stale machine-wide vars; Docker has no
                        # .env in the image so compose-provided env is untouched
                        os.environ[k.strip()] = v.strip()
            return


_load_env_file()

for _k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASS"):
    if not os.environ.get(_k):
        raise SystemExit(_k + " not set - copy .env.example to .env and fill in your SMTP settings")

SMTP_HOST = os.environ["SMTP_HOST"]
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ["SMTP_USER"]
SMTP_PASS = os.environ["SMTP_PASS"]
CONTACT = os.environ.get("CONTACT_EMAIL", "info@hofbegroups.com")
FROM = os.environ.get("FROM_EMAIL", SMTP_USER)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_hits = {}  # ponytail: in-memory per-IP rate limit; move to nginx limit_req if abused


def clean(v, n):
    """Strip CR/LF (header injection) and cap length."""
    return re.sub(r"[\r\n]+", " ", str(v))[:n].strip()


def send(to, subject, body, reply_to=None):
    m = EmailMessage()
    m["From"] = FROM
    m["To"] = to
    m["Subject"] = subject
    if reply_to:
        m["Reply-To"] = reply_to
    m.set_content(body)
    if SMTP_PORT == 465:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20) as s:
            s.login(SMTP_USER, SMTP_PASS)
            s.send_message(m)
    else:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as s:
            s.starttls()
            s.login(SMTP_USER, SMTP_PASS)
            s.send_message(m)


# Local convenience: when run from the repo, also serve the site itself so
# http://localhost:8025 is the full stack. In Docker the image has no
# index.html so GETs 404 and nginx remains the only static server.
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SERVE_STATIC = os.path.isfile(os.path.join(ROOT, "index.html"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        if not SERVE_STATIC:
            return self._json(404, {"error": "not found"})
        super().do_GET()

    def _json(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        if self.path != "/api/contact":
            return self._json(404, {"error": "not found"})

        ip = self.headers.get("X-Real-IP") or self.client_address[0]
        now = time.time()
        _hits[ip] = [t for t in _hits.get(ip, []) if now - t < 3600]
        if len(_hits[ip]) >= 5:
            return self._json(429, {"error": "too many requests"})

        try:
            length = min(int(self.headers.get("Content-Length", 0)), 20000)
            data = json.loads(self.rfile.read(length))
        except (ValueError, TypeError):
            return self._json(400, {"error": "bad request"})

        name = clean(data.get("name", ""), 100)
        email = clean(data.get("email", ""), 200)
        company = clean(data.get("company", ""), 200)
        phone = clean(data.get("phone", ""), 50)
        message = str(data.get("message", ""))[:5000].strip()
        if not name or not message or not EMAIL_RE.match(email):
            return self._json(400, {"error": "invalid fields"})

        _hits[ip].append(now)
        try:
            send(
                CONTACT,
                "New demo request from " + name,
                "New contact form submission\n\n"
                "Name:    " + name + "\n"
                "Email:   " + email + "\n"
                "Company: " + (company or "-") + "\n"
                "Phone:   " + (phone or "-") + "\n\n"
                "Message:\n" + message + "\n",
                reply_to=email,
            )
            send(
                email,
                "We received your request - Infotech",
                "Hi " + name + ",\n\n"
                "Thanks for reaching out to Infotech. We've received your message "
                "and our team will get back to you shortly.\n\n"
                "Your message:\n" + message + "\n\n"
                "-- \nInfotech - A Division of HOFBE Groups\n" + CONTACT + "\n",
            )
        except Exception as e:  # noqa: BLE001 - report send failure to the client
            print("MAIL ERROR:", e, flush=True)
            return self._json(502, {"error": "mail delivery failed"})
        return self._json(200, {"ok": True})

    def log_message(self, fmt, *args):
        print(self.client_address[0], fmt % args, flush=True)


if __name__ == "__main__":
    print("mail endpoint listening on :8025", flush=True)
    ThreadingHTTPServer(("0.0.0.0", 8025), Handler).serve_forever()
