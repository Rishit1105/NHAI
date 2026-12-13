"""Back up, check or restore PRAMAAN's data.

    python backend/scripts/backup.py backup  /mnt/nhai-backup/pramaan
    python backend/scripts/backup.py check   /mnt/nhai-backup/pramaan/pramaan-backup-20261213-020000.tar.gz
    python backend/scripts/backup.py restore /mnt/nhai-backup/pramaan/pramaan-backup-20261213-020000.tar.gz

Stop the server before a restore. The state being replaced is kept in backend/data/restore-<time>/.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import db, ops  # noqa: E402

if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("backup", "check", "restore"):
        sys.exit(__doc__)
    db.init()
    cmd, arg = sys.argv[1], Path(sys.argv[2])
    r = ops.backup(arg) if cmd == "backup" else ops.check(arg) if cmd == "check" else ops.restore(arg)
    if cmd == "check":
        r = {"ok": r["ok"], "bad": r["bad"], "made": r["manifest"]["made"], "files": len(r["manifest"]["files"]), "audit": r["manifest"]["audit"]}
    print(json.dumps(r, indent=1))
    sys.exit(0 if r.get("ok", True) and r.get("audit_ok", True) else 1)
