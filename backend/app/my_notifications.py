"""Student > Notifications: personal na abiso (user_notifications) + announcements ng accounting, iisang feed."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .db import get_db
from .deps import require_roles
from .models import User
from .office import notifications as announcements

router = APIRouter(prefix="/api/student/notifications", tags=["my-notifications"])
student_only = require_roles("student")


@router.get("")
def feed(db: Session = Depends(get_db), user: User = Depends(student_only)):
    mine = db.execute(text("""SELECT id, kind, title, message, link, created_at, read_at IS NOT NULL AS read
        FROM user_notifications WHERE user_id = :u ORDER BY created_at DESC, id DESC LIMIT 100"""), {"u": user.id}).mappings().all()
    items = [{"key": f"p-{r['id']}", "source": "personal", "id": r["id"], "kind": r["kind"], "title": r["title"],
              "message": r["message"], "link": r["link"], "created_at": r["created_at"].isoformat(), "read": r["read"]} for r in mine]
    for a in announcements(db, user):  # galing sa accounting: para sa course/year/balance ng student na ito
        items.append({"key": f"a-{a['id']}", "source": "announcement", "id": a["id"], "kind": a["type"], "title": a["title"],
                      "message": a["message"], "link": None, "created_at": a["created_at"].isoformat(), "read": True})
    items.sort(key=lambda i: i["created_at"], reverse=True)
    return {"items": items, "unread": sum(1 for i in items if not i["read"])}


@router.get("/unread-count")
def unread_count(db: Session = Depends(get_db), user: User = Depends(student_only)):
    n = db.execute(text("SELECT count(*) FROM user_notifications WHERE user_id = :u AND read_at IS NULL"), {"u": user.id}).scalar()
    return {"unread": n}


@router.post("/read-all")
def read_all(db: Session = Depends(get_db), user: User = Depends(student_only)):
    db.execute(text("UPDATE user_notifications SET read_at = now() WHERE user_id = :u AND read_at IS NULL"), {"u": user.id})
    db.commit()
    return {"ok": True}


@router.post("/{nid}/read")
def read_one(nid: int, db: Session = Depends(get_db), user: User = Depends(student_only)):
    n = db.execute(text("UPDATE user_notifications SET read_at = coalesce(read_at, now()) WHERE id = :i AND user_id = :u"),
                   {"i": nid, "u": user.id}).rowcount
    if not n:
        raise HTTPException(404, "Notification not found.")
    db.commit()
    return {"ok": True}