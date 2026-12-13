from dataclasses import dataclass


@dataclass(frozen=True)
class MemberWindow:
    user_id: str
    user_name: str
    weekday: int       # 0=Mon..6=Sun
    start_minute: int  # 0..1440
    end_minute: int


def find_best_slots(
    members: list[tuple[str, str]],
    windows: list[MemberWindow],
    duration_minutes: int = 60,
    step_minutes: int = 30,
    top_n: int = 10,
) -> list[dict]:
    """Ranks weekly slots by how many members are free, listing who is missing."""
    if not members:
        return []

    by_user_day: dict[tuple[str, int], list[tuple[int, int]]] = {}
    for w in windows:
        by_user_day.setdefault((w.user_id, w.weekday), []).append((w.start_minute, w.end_minute))

    slots = []
    for day in range(7):
        for start in range(8 * 60, 22 * 60 - duration_minutes + 1, step_minutes):
            end = start + duration_minutes
            available = []
            missing = []
            for uid, name in members:
                user_windows = by_user_day.get((uid, day), [])
                if any(ws <= start and we >= end for ws, we in user_windows):
                    available.append(name)
                else:
                    missing.append(name)
            if available:
                slots.append(
                    {
                        "weekday": day,
                        "start_minute": start,
                        "end_minute": end,
                        "available_count": len(available),
                        "total_members": len(members),
                        "missing": missing,
                    }
                )

    slots.sort(key=lambda s: (-s["available_count"], s["weekday"], s["start_minute"]))
    return slots[:top_n]