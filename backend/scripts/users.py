"""Manage PRAMAAN users on this machine. Adding the first user turns sign-in on for everyone.

    python scripts/users.py add NAME ROLE        (asks for the password; ROLE is viewer, officer or admin)
    python scripts/users.py list
    python scripts/users.py remove NAME
"""
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import auth, db  # noqa: E402

db.init()
auth.init()
a = sys.argv[1:]
if a[:1] == ["add"] and len(a) == 3:
    p = getpass.getpass(f"Password for {a[1]}: ")
    if p != getpass.getpass("Again: "):
        sys.exit("The two passwords differ.")
    try:
        first = not auth.enabled()
        auth.add_user(a[1], a[2], p)
    except ValueError as e:
        sys.exit(str(e))
    print(f"{a[1]} is now {a[2]}." + (" Sign-in is now on: every user must sign in." if first else ""))
elif a[:1] == ["list"]:
    for u in auth.users():
        print(f"{u['name']:<24} {u['role']}")
    print("Sign-in is", "on" if auth.enabled() else "off (no users)")
elif a[:1] == ["remove"] and len(a) == 2:
    print("Removed." if auth.remove_user(a[1]) else "No such user.")
    if not auth.enabled():
        print("No users are left, so sign-in is off.")
else:
    sys.exit(__doc__)
