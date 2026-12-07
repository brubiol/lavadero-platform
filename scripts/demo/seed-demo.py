#!/usr/bin/env python3
"""seed-demo.py: fill a freshly scrubbed DEMO database with fictional activity.

Everything goes through the public REST API, so the data obeys the same
pricing, cash and payroll rules as real use. Standard library only, so it runs
in a bare python:3.12-alpine container next to the demo API.

Env:
  API_URL        default http://localhost:8080
  DEMO_PASSWORD  required; shared public password of the demo-* accounts
  DEMO_DAYS      days of history before today (default 42)
  SEED_MODE      "tick" adds a few tickets for right now instead of seeding
                 (run every 30 minutes during business hours); "ai" runs the
                 AI alerts and forecast (after backdate.sql)

Each role does its own work (cashier: tickets, expenses, cash counts; manager:
withdrawals, advances, shift close; owner: payroll), so the audit trail and the
Vigilancia screen look like a real week. Today starts empty: tickets are added by
the tick job as the day goes, so nothing is ever stamped in the future.
"""

import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone

API_URL = os.environ.get("API_URL", "http://localhost:8080").rstrip("/")
PASSWORD = os.environ.get("DEMO_PASSWORD", "")
DAYS = int(os.environ.get("DEMO_DAYS", "42"))

# Reynosa has had no DST since 2022: local time is always UTC-6.
LOCAL_UTC_OFFSET = timedelta(hours=-6)

rng = random.Random(20261206)
token = None
tokens = {}
OWNER, MANAGER, CASHIER = "demo-dueno", "demo-gerente", "demo-operador"


def log(msg):
    print(f"[seed-demo] {msg}", flush=True)


def request(method, path, body=None, ok=(200, 201, 204)):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API_URL + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        detail = err.read().decode(errors="replace")[:400]
        if err.code in ok:
            return None
        raise RuntimeError(f"{method} {path} -> {err.code}: {detail}") from None


def get(path):
    return request("GET", path)


def post(path, body=None):
    return request("POST", path, body or {})


def patch(path, body):
    return request("PATCH", path, body)


def at_local(day, hour, minute=0):
    local = datetime(day.year, day.month, day.day, hour, minute)
    return (local - LOCAL_UTC_OFFSET).replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


def wait_for_api():
    for _ in range(90):
        try:
            urllib.request.urlopen(API_URL + "/actuator/health", timeout=5)
            return
        except Exception:
            time.sleep(2)
    raise RuntimeError(f"API not healthy at {API_URL}")


def login(username):
    global token
    token = None
    resp = post("/api/v1/auth/login", {"username": username, "password": PASSWORD})
    tokens[username] = resp["accessToken"]
    token = tokens[username]


def as_user(username):
    global token
    if username not in tokens:
        login(username)
    token = tokens[username]


def local_now():
    return datetime.now(timezone.utc) + LOCAL_UTC_OFFSET


# ── Fictional roster ─────────────────────────────────────────────────────────
WASHERS = ["BETO", "JORGE", "KEVIN", "BRAYAN", "OSCAR", "IVAN", "DIEGO", "FER"]
SALARIED = [("MARTIN (ENCARGADO)", 2400), ("SOFIA (CAJERA)", 2200)]

CARS = ["VERSA", "SENTRA", "AVEO", "SPARK", "JETTA", "CIVIC", "COROLLA", "MAZDA 3",
        "TSURU", "CRV", "RAV4", "TUCSON", "EXPLORER", "TAHOE", "CHEYENNE", "LOBO",
        "RAM 1500", "SILVERADO", "F150", "SIENNA", "ODYSSEY", "FRONTIER", "HILUX"]
COLORS = ["BLANCO", "NEGRO", "GRIS", "PLATA", "ROJO", "AZUL", "VINO", "ARENA"]

CUSTOMERS = [
    ("ANA LUCIA GARZA", "8995550101", "Viene los sábados"),
    ("ROBERTO SALINAS", "8995550102", "Flotilla de 3 camionetas"),
    ("PATRICIA OCHOA", "8995550103", "Prefiere lavado sin cera"),
    ("HECTOR VILLARREAL", "8995550104", ""),
    ("MONICA TREVIÑO", "8995550105", "Paquete de lavados"),
    ("GERARDO CANTU", "8995550106", "Taxi"),
    ("DANIELA RIOS", "8995550107", ""),
    ("ALEJANDRO PEÑA", "8995550108", "Cliente nuevo"),
    ("SILVIA MORALES", "8995550109", "Paga con tarjeta"),
    ("RAUL ESPINOZA", "8995550110", "Camioneta de trabajo"),
]

PRODUCT_PRICES = {
    "AROMA": (25, 18), "AROMA_PIEL": (35, 22), "CARBON_ARPILLA": (80, 55),
    "CARBON_CHICO": (40, 28), "CHOCOLATE": (25, 16), "CUERO": (35, 24),
    "GLICERINA": (45, 32), "PASTA": (90, 65), "SHAMPOO": (220, 175),
    "SUERO": (40, 28), "TAPETE": (80, 55),
}


def weighted(choices):
    items, weights = zip(*choices)
    return rng.choices(items, weights=weights, k=1)[0]


def ensure_users():
    existing = {u["username"] for u in get("/api/v1/admin/users")}
    for username, full_name, role in [
        ("demo-gerente", "Gerente Demo", "GERENTE"),
        ("demo-operador", "Operador Demo", "OPERADOR"),
    ]:
        if username not in existing:
            post("/api/v1/admin/users", {"username": username, "password": PASSWORD,
                                         "fullName": full_name, "role": role})
    log("demo users ready")


def create_employees():
    washers = []
    for name in WASHERS:
        emp = post("/api/v1/employees", {"fullName": name, "payrollType": "COMMISSION",
                                         "commissionRate": 30.00, "baseWeeklySalary": 0,
                                         "productivityBonusRate": 0})
        washers.append(emp["id"])
    salaried = []
    for name, salary in SALARIED:
        emp = post("/api/v1/employees", {"fullName": name, "payrollType": "SALARY",
                                         "baseWeeklySalary": salary, "commissionRate": 0,
                                         "productivityBonusRate": 0})
        salaried.append(emp["id"])
    log(f"{len(washers)} washers + {len(salaried)} salaried staff created")
    return washers, salaried


def catalog():
    service_types = get("/api/v1/service-types")
    services = {s["code"]: s["id"] for s in service_types}
    names = {s["id"]: s["name"] for s in service_types}
    sizes = {s["code"]: s["id"] for s in get("/api/v1/vehicle-sizes")}
    prices = {(p["serviceTypeId"], p["vehicleSizeId"]): float(p["amount"])
              for p in get(f"/api/v1/service-prices?effective_on={date.today().isoformat()}")}
    return services, sizes, names, prices


def stock_products(start_day):
    products = {p["sku"]: p for p in get("/api/v1/products?active=true")}
    for sku, (price, cost) in PRODUCT_PRICES.items():
        product = products.get(sku)
        if not product:
            continue
        patch(f"/api/v1/products/{product['id']}", {"currentUnitPrice": price})
        post("/api/v1/inventory/purchases", {"productId": product["id"], "quantity": rng.randint(25, 60),
                                             "unitPrice": cost, "movementDate": at_local(start_day, 8)})
    log("inventory priced and stocked")
    return {sku: products[sku]["id"] for sku in PRODUCT_PRICES if sku in products}


def create_customers(services, sizes):
    ids = []
    for name, phone, notes in CUSTOMERS:
        ids.append(post("/api/v1/customers", {"name": name, "phone": phone, "notes": notes})["id"])
    for customer_id, size in [(ids[4], "MEDIANO"), (ids[1], "GRANDE"), (ids[0], "CHICO")]:
        post(f"/api/v1/customers/{customer_id}/packages",
             {"serviceTypeId": services["LAV_ASPIRADO"], "vehicleSizeId": sizes[size],
              "washesTotal": rng.choice([5, 10]), "paymentMethod": "CASH",
              "notes": "Paquete demo"})
    log(f"{len(ids)} customers created, 3 with prepaid packages")
    return ids


def tickets_for(day, rainy):
    weekend = day.weekday() >= 5
    count = rng.randint(38, 52) if weekend else rng.randint(20, 34)
    if rainy:
        count = rng.randint(4, 10)
    return count


def create_ticket(day, bday, shift_id, shift_type, washers_today, services, sizes, names, prices, customers,
                  occurred_at=None):
    service = weighted([("LAV_ASPIRADO", 62), ("LAV_EXTERIOR", 22), ("ASPIRADO", 9), ("PRESION", 4)])
    size = weighted([("CHICO", 28), ("SEDAN", 24), ("MEDIANO", 26), ("GRANDE", 16),
                     ("MOTO", 3), ("PERSONAL_M", 3)])
    if service == "PRESION" and size not in ("CHICO", "SEDAN", "MEDIANO", "GRANDE"):
        size = "SEDAN"
    if service == "ASPIRADO" and size == "PERSONAL_M":
        size = "MEDIANO"
    hour = rng.randint(8, 13) if shift_type == "MATUTINO" else rng.randint(14, 18)
    body = {
        "businessDayId": bday, "shiftId": shift_id,
        "serviceTypeId": services[service], "vehicleSizeId": sizes[size],
        "currency": "MXN",
        "paymentMethod": weighted([("CASH", 78), ("CARD", 13), ("TRANSFER", 9)]),
        "employeeIds": rng.sample(washers_today, k=2 if size in ("GRANDE", "PERSONAL_M") and rng.random() < 0.5 else 1),
        "vehicleDescription": f"{rng.choice(CARS)} {rng.choice(COLORS)}",
        # Vespertino opens at 14:10 (see backdate.sql), so 2 p.m. afternoon cars come after that.
        "occurredAt": occurred_at or at_local(day, hour, rng.randint(10 if hour == 14 else 0, 59)),
    }
    if rng.random() < 0.08 and size in ("CHICO", "SEDAN", "MEDIANO", "GRANDE"):
        extra = services[rng.choice(["LAV_MOTOR", "LAV_MOTOR", "ENCERADO"])]
        body["extraServiceTypeIds"] = [extra]
        # Same as the capture screen: the server stores add-ons as lines but charges
        # base + add-ons only through priceOverride, with a "+ Name" note.
        base = prices.get((body["serviceTypeId"], body["vehicleSizeId"]))
        add = prices.get((extra, body["vehicleSizeId"]))
        if base is not None and add is not None:
            body["priceOverride"] = base + add
            body["notes"] = f"+ {names[extra]}"
    if rng.random() < 0.12:
        body["customerId"] = rng.choice(customers)
    if rng.random() < 0.012:
        body["courtesy"] = True
        body["courtesyReason"] = "Cortesía por retraso"
    post("/api/v1/tickets", body)


def denominations(amount):
    remaining = int(amount)
    counts = {}
    for field, value in [("bills500", 500), ("bills200", 200), ("bills100", 100), ("bills50", 50),
                         ("bills20", 20), ("coins10", 10), ("coins5", 5), ("coins2", 2), ("coins1", 1)]:
        counts[field], remaining = divmod(remaining, value)
    counts["morrallaTotal"] = round(float(amount) - int(amount), 2)
    return counts


def close_shift(shift_id):
    as_user(CASHIER)
    summary = get(f"/api/v1/shifts/{shift_id}/close-summary")
    expected = float(summary.get("expectedCash") or 0)
    roll = rng.random()
    variance = -rng.choice([10, 20, 50, 100]) if roll < 0.10 else rng.choice([5, 10, 20]) if roll < 0.16 else 0
    counted = max(0.0, expected + variance)
    cash_count = post("/api/v1/cash-counts", {"shiftId": shift_id, "currency": "MXN", **denominations(counted)})
    reason = None
    if variance < 0:
        reason = rng.choice(["Cambio mal entregado", "Error al cobrar", "Faltante sin explicar"])
    elif variance > 0:
        reason = "Sobrante de propinas"
    as_user(MANAGER)
    post(f"/api/v1/shifts/{shift_id}/close", {"cashCountId": cash_count["id"], "closingReason": reason})


def money_for_day(day, bday, mat, washers_today):
    iso = day.isoformat()
    as_user(CASHIER)
    if day.weekday() in (1, 4):
        post("/api/v1/expenses", {"businessDayId": bday, "shiftId": mat, "expenseDate": iso,
                                  "category": "GARRAFON_DE_AGUA", "amount": 90, "description": "Garrafones"})
    if day.weekday() == 0:
        post("/api/v1/expenses", {"businessDayId": bday, "shiftId": mat, "expenseDate": iso,
                                  "category": "MATERIAL", "amount": rng.choice([640, 720, 815, 900]),
                                  "description": "Shampoo, cera y microfibras"})
        post("/api/v1/expenses", {"businessDayId": bday, "shiftId": mat, "expenseDate": iso,
                                  "category": "BASURA", "amount": 150, "description": "Recolección semanal"})
    if day.day == 5:
        post("/api/v1/expenses", {"businessDayId": bday, "shiftId": mat, "expenseDate": iso,
                                  "category": "CFE", "amount": rng.choice([1740, 1980, 2210]),
                                  "description": "Recibo de luz"})
    if day.day == 10:
        post("/api/v1/expenses", {"businessDayId": bday, "shiftId": mat, "expenseDate": iso,
                                  "category": "TELMEX", "amount": 499, "description": "Internet y teléfono"})
    as_user(MANAGER)
    if rng.random() < 0.35:
        post("/api/v1/employee-advances", {"businessDayId": bday, "shiftId": mat, "advanceDate": iso,
                                           "employeeId": rng.choice(washers_today),
                                           "amount": rng.choice([100, 150, 200, 300]),
                                           "reason": "Adelanto de semana"})


def opener(day):
    """The cashier can only open today and take today's attendance; past days are a manager's backfill."""
    return CASHIER if day == local_now().date() else MANAGER


def attendance_for_day(day, washers, salaried, rainy):
    as_user(opener(day))
    present = []
    rest_washer = washers[day.toordinal() % len(washers)]
    for emp in washers + salaried:
        if rainy:
            status = "WEATHER"
        elif emp == rest_washer:
            status = "REST_DAY"
        elif emp in washers and rng.random() < 0.035:
            status = "ABSENT"
        else:
            status = "PRESENT"
        body = {"employeeId": emp, "workDate": day.isoformat(), "status": status}
        if status == "PRESENT":
            body["clockIn"] = at_local(day, 7, rng.randint(40, 59))
        post("/api/v1/attendance", body)
        if status == "PRESENT" and emp in washers:
            present.append(emp)
    if rainy:
        # On rain days the few cars that come are washed by whoever showed up anyway.
        present = rng.sample(washers, 3)
    return present


def sell_products(day, product_ids, shift_id, washers_today):
    as_user(MANAGER)
    for _ in range(rng.randint(1, 5)):
        sku = rng.choice(list(product_ids))
        post("/api/v1/inventory/sales", {"productId": product_ids[sku], "quantity": rng.randint(1, 2),
                                         "employeeId": rng.choice(washers_today), "shiftId": shift_id,
                                         "movementDate": at_local(day, rng.randint(9, 17), rng.randint(0, 59))})


def payroll(first_day, today):
    as_user(OWNER)
    start = first_day + timedelta(days=(6 - first_day.weekday()) % 7)  # first Sunday in the window
    this_week = today - timedelta(days=(today.weekday() + 1) % 7)
    while start <= this_week:
        try:
            period = post("/api/v1/payroll/periods", {"startDate": start.isoformat()})
            post(f"/api/v1/payroll/periods/{period['id']}/compute")
            if start + timedelta(days=13) < today:
                post(f"/api/v1/payroll/periods/{period['id']}/lock")
        except RuntimeError as err:
            log(f"payroll week {start}: {err}")
        start += timedelta(days=7)
    log("payroll weeks created")


def main():
    if not PASSWORD:
        sys.exit("DEMO_PASSWORD is required")
    wait_for_api()
    login(OWNER)
    ensure_users()

    today = local_now().date() if "SEED_TODAY" not in os.environ else date.fromisoformat(os.environ["SEED_TODAY"])
    first_day = today - timedelta(days=DAYS)

    washers, salaried = create_employees()
    services, sizes, names, prices = catalog()
    product_ids = stock_products(first_day)
    customers = create_customers(services, sizes)

    total = 0
    day = first_day
    while day <= today:
        rainy = rng.random() < 0.06 and day != today
        as_user(opener(day))
        bday = post("/api/v1/business-days/open", {"businessDate": day.isoformat()})["id"]
        mat = post("/api/v1/shifts/open", {"businessDayId": bday, "shiftType": "MATUTINO"})["id"]
        washers_today = attendance_for_day(day, washers, salaried, rainy)
        if day == today:
            break  # today's tickets come from the tick job, in real time

        count = tickets_for(day, rainy)
        morning = round(count * 0.55)
        # One shift at a time, as at the store: Vespertino opens after Matutino's corte.
        as_user(CASHIER)
        for _ in range(morning):
            create_ticket(day, bday, mat, "MATUTINO", washers_today, services, sizes, names, prices, customers)
        money_for_day(day, bday, mat, washers_today)
        sell_products(day, product_ids, mat, washers_today)
        close_shift(mat)

        as_user(opener(day))
        ves = post("/api/v1/shifts/open", {"businessDayId": bday, "shiftType": "VESPERTINO"})["id"]
        as_user(CASHIER)
        for _ in range(count - morning):
            create_ticket(day, bday, ves, "VESPERTINO", washers_today, services, sizes, names, prices, customers)
        if day.weekday() >= 5:
            as_user(MANAGER)
            post("/api/v1/withdrawals", {"businessDayId": bday, "shiftId": ves, "withdrawalDate": day.isoformat(),
                                         "amount": rng.choice([1000, 1500, 2000]), "reason": "Retiro a caja fuerte"})
        close_shift(ves)
        total += count
        day += timedelta(days=1)
    log(f"{DAYS} days and {total} tickets created; today is open with no tickets yet")

    payroll(first_day, today)

    # A real owner would have reviewed old flags already; leave only the newest pending.
    as_user(OWNER)
    flagged = sorted(get("/api/v1/audit-events/flagged"), key=lambda e: e["id"])
    for event in flagged[:-4]:
        post(f"/api/v1/audit-events/{event['id']}/review")
    log(f"{max(0, len(flagged) - 4)} older flagged events marked reviewed")

    log("done")


def ai():
    """Run alerts and the forecast once backdate.sql has filled the daily history they read."""
    wait_for_api()
    yesterday = local_now().date() - timedelta(days=1)
    as_user(OWNER)
    for label, path in [
        ("AI alerts", f"/api/v1/ai/alerts/run?from={(yesterday - timedelta(days=6)).isoformat()}&to={yesterday.isoformat()}"),
        ("7-day forecast", "/api/v1/ai/forecast/run?days=7"),
    ]:
        try:
            post(path)
            log(f"{label} generated")
        except RuntimeError as err:
            log(f"{label} skipped: {err}")


def tick():
    """Add 1-3 tickets stamped in the last half hour, and hand over to Vespertino at 2 p.m."""
    now = local_now()
    if not 8 <= now.hour < 20:
        log("outside business hours, nothing to add")
        return
    rng.seed(time.time_ns())
    wait_for_api()
    today = now.date()

    as_user(MANAGER)
    services, sizes, names, prices = catalog()
    washers = {e["id"] for e in get("/api/v1/employees?active=true") if e["payrollType"] == "COMMISSION"}
    days = get(f"/api/v1/business-days?from={today}&to={today}")
    if not days:
        log("no business day for today; waiting for the nightly reset")
        return
    bday = days[0]["id"]
    shifts = {s["shiftType"]: s for s in get(f"/api/v1/shifts?business_day_id={bday}")}
    mat, ves = shifts.get("MATUTINO"), shifts.get("VESPERTINO")
    if now.hour >= 14 and not ves:
        if mat and mat["status"] == "OPEN":
            close_shift(mat["id"])
            log("morning shift closed")
        as_user(CASHIER)
        ves = post("/api/v1/shifts/open", {"businessDayId": bday, "shiftType": "VESPERTINO"})
        log("afternoon shift opened")
    shift = mat if now.hour < 14 else ves
    if not shift or shift["status"] != "OPEN":
        log("no open shift right now (a visitor may have closed it)")
        return

    as_user(CASHIER)
    present = [a["employeeId"] for a in get(f"/api/v1/attendance?date={today}")
               if a["status"] == "PRESENT" and a["employeeId"] in washers] or list(washers)
    customers = [c["id"] for c in get("/api/v1/customers")]
    count = rng.randint(2, 3) if today.weekday() >= 5 else rng.randint(1, 2)
    utc_now = datetime.now(timezone.utc)
    for _ in range(count):
        stamp = (utc_now - timedelta(minutes=rng.randint(0, 28))).isoformat().replace("+00:00", "Z")
        create_ticket(today, bday, shift["id"], shift["shiftType"], present, services, sizes, names, prices,
                      customers, occurred_at=stamp)
    log(f"{count} tickets added to {shift['shiftType']}")


if __name__ == "__main__":
    if not PASSWORD:
        sys.exit("DEMO_PASSWORD is required")
    {"tick": tick, "ai": ai}.get(os.environ.get("SEED_MODE", ""), main)()
