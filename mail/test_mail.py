"""Self-check for the mail endpoint: run `python mail/test_mail.py`.

Boots the real HTTP handler with smtplib stubbed out, submits a form,
and asserts both emails (request + visitor confirmation) are composed
with the right recipients and headers. No network, no credentials.
"""
import json
import os
import threading
import urllib.request
import urllib.error

os.environ.update(
    SMTP_HOST="smtp.zoho.com", SMTP_PORT="465",
    SMTP_USER="info@hofbegroups.com", SMTP_PASS="stub",
    CONTACT_EMAIL="info@hofbegroups.com", FROM_EMAIL="info@hofbegroups.com",
)

import smtplib  # noqa: E402

sent = []


class FakeSMTP:
    def __init__(self, *a, **k): pass
    def __enter__(self): return self
    def __exit__(self, *a): pass
    def starttls(self): pass
    def login(self, user, pw): pass
    def send_message(self, msg): sent.append(msg)


smtplib.SMTP = smtplib.SMTP_SSL = FakeSMTP

import app  # noqa: E402
from http.server import ThreadingHTTPServer  # noqa: E402

server = ThreadingHTTPServer(("127.0.0.1", 8026), app.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def post(payload):
    req = urllib.request.Request(
        "http://127.0.0.1:8026/api/contact",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        return urllib.request.urlopen(req).status
    except urllib.error.HTTPError as e:
        return e.code


# invalid email rejected, nothing sent
assert post({"name": "A", "email": "not-an-email", "message": "hi"}) == 400
assert sent == []

# header-injection attempt is neutralized
status = post({
    "name": "Nizar\r\nBcc: attacker@evil.com",
    "email": "nizardev41@gmail.com",
    "company": "Al Wahdania General Trading Co LLC",
    "phone": "+971529532898",
    "message": "Need an inventory system.",
})
assert status == 200, status
assert len(sent) == 2, sent

request_mail, confirm_mail = sent
assert request_mail["To"] == "info@hofbegroups.com"
assert request_mail["Reply-To"] == "nizardev41@gmail.com"
# newlines stripped -> the Bcc stays literal text in the subject, never a real header
assert "Bcc" not in request_mail
assert "\n" not in request_mail["Subject"] and "\r" not in request_mail["Subject"]
assert "Al Wahdania" in request_mail.get_content()

assert confirm_mail["To"] == "nizardev41@gmail.com"
assert confirm_mail["From"] == "info@hofbegroups.com"
assert "received your request" in confirm_mail["Subject"].lower()
assert "Need an inventory system." in confirm_mail.get_content()

server.shutdown()
print("OK: request mail  ->", request_mail["To"], "| subject:", request_mail["Subject"])
print("OK: confirm mail  ->", confirm_mail["To"], "| subject:", confirm_mail["Subject"])
print("All mail pipeline checks passed.")
