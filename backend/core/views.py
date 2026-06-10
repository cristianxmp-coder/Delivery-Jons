import json
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal
from html import escape
from io import BytesIO

from django.conf import settings
from django.db.models import Max
from django.shortcuts import render, get_object_or_404, redirect
from django.http import HttpResponse, JsonResponse
from django.contrib.auth.decorators import login_required
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import (
    Role,
    Product,
    Order,
    OrderItem,
    Payroll,
    PayrollItem,
    WorkerProfile,
    PettyCashLoan,
    PettyCashPayment,
)
from .forms import OrderForm, ProductForm
from reportlab.pdfgen import canvas


def money(value):
    return Decimal(value or 0).quantize(Decimal("0.01"))


def product_payload(product):
    return {
        "id": f"d{product.id}",
        "name": product.name,
        "category": product.role.name,
        "price": float(product.price),
    }


def worker_payload(worker):
    return {
        "id": worker.external_id,
        "name": worker.name,
        "username": worker.username,
        "password": worker.password,
        "role": worker.role,
        "route": worker.route,
        "phone": worker.phone,
        "email": worker.email,
        "documentId": worker.document_id,
        "permissions": worker.permissions,
    }


def petty_cash_payload(loan):
    return {
        "id": loan.external_id,
        "workerId": loan.worker_id,
        "workerName": loan.worker_name,
        "amount": float(loan.amount),
        "amountPaid": float(loan.amount_paid),
        "reason": loan.reason,
        "createdAt": loan.created_at.strftime("%Y-%m-%d %H:%M"),
        "payments": [
            {
                "id": f"pcp{payment.id}",
                "amount": float(payment.amount),
                "workerId": payment.worker_id,
                "workerName": payment.worker_name,
                "timestamp": payment.created_at.strftime("%Y-%m-%d %H:%M"),
                "type": "pago_completo" if loan.balance_due == 0 else "abono",
            }
            for payment in loan.payments.all()
        ],
    }


def order_payload(order):
    items = [
        {
            "dishId": f"d{item.product_id}" if item.product_id else "",
            "name": item.description,
            "category": item.product.role.name if item.product_id and item.product.role_id else "",
            "description": item.description,
            "quantity": item.quantity,
            "unit_price": float(item.unit_price),
            "price": float(item.unit_price),
            "tax_rate": float(item.tax_rate),
            "subtotal": float(item.subtotal),
            "tax_amount": float(item.tax_amount),
            "total": float(item.total),
        }
        for item in order.items.all()
    ]
    if not items:
        items = [{
            "description": order.name,
            "quantity": 1,
            "unit_price": float(order.price),
            "tax_rate": 0,
            "subtotal": float(order.price),
            "tax_amount": 0,
            "total": float(order.price),
        }]

    return {
        "id": order.id,
        "frontend_id": order.quote_number or f"P{order.id:03d}",
        "quote_number": order.quote_number or f"S{order.id:05d}",
        "client_name": order.customer,
        "client_phone": order.client_phone,
        "billing_address": order.billing_address,
        "delivery_address": order.delivery_address or order.billing_address,
        "contact_name": order.contact_name or order.customer,
        "route": order.route,
        "assigned_to": order.assigned_to,
        "delivery_type": order.delivery_type,
        "observations": order.observations,
        "payment_status": order.payment_status,
        "amount_paid": float(order.amount_paid),
        "total_amount": float(order.total_amount),
        "balance_due": float(order.balance_due),
        "created_at": order.created_at.isoformat(),
        "due_date": order.due_date.isoformat() if order.due_date else "",
        "items": items,
        "payments": [
            {
                "amount": float(payment.amount),
                "note": payment.note,
                "created_by": str(payment.created_by or ""),
                "created_at": payment.created_at.isoformat(),
            }
            for payment in order.payments.all()
        ],
    }


def frontend_order_payload(order):
    payload = order_payload(order)
    return {
        "id": payload["frontend_id"],
        "clientName": payload["client_name"],
        "clientAddress": payload["delivery_address"] or payload["billing_address"],
        "clientPhone": payload["client_phone"],
        "items": [
            {
                "dishId": item.get("dishId"),
                "name": item["description"],
                "quantity": item["quantity"],
                "price": item["unit_price"],
                "category": item.get("category", ""),
            }
            for item in payload["items"]
        ],
        "observations": payload["observations"],
        "route": payload["route"],
        "assignedTo": payload["assigned_to"],
        "deliveryStatus": "pending",
        "paymentStatus": payload["payment_status"],
        "totalAmount": payload["total_amount"],
        "amountPaid": payload["amount_paid"],
        "isDebtor": payload["balance_due"] > 0,
        "paymentCommitment": payload["due_date"],
        "paymentHistory": [
            {
                "id": f"ph{index}",
                "amount": payment["amount"],
                "workerId": "",
                "workerName": payment["created_by"] or "Sistema",
                "timestamp": payment["created_at"],
                "type": "pago_completo" if payload["balance_due"] == 0 else "abono",
            }
            for index, payment in enumerate(payload["payments"])
        ],
        "createdAt": order.created_at.strftime("%Y-%m-%d %H:%M"),
    }


def order_lookup(frontend_id):
    if str(frontend_id).isdigit():
        return Order.objects.filter(id=frontend_id).first()
    return Order.objects.filter(quote_number=frontend_id).first()


def sync_order_from_payload(data):
    frontend_id = str(data.get("id") or "").strip()
    order = order_lookup(frontend_id) if frontend_id else None
    items = data.get("items") or []
    total = sum(Decimal(str(item.get("price", 0))) * int(item.get("quantity", 1) or 1) for item in items)
    amount_paid = min(Decimal(str(data.get("amountPaid", 0) or 0)), total)
    defaults = {
        "quote_number": frontend_id,
        "name": data.get("clientName", "")[:200] or frontend_id or "Pedido",
        "price": money(total),
        "client_name": data.get("clientName", "")[:200],
        "client_phone": data.get("clientPhone", "")[:20],
        "billing_address": data.get("clientAddress", "")[:255],
        "delivery_address": data.get("clientAddress", "")[:255],
        "contact_name": data.get("clientName", "")[:200],
        "route": data.get("route", "")[:120],
        "assigned_to": data.get("assignedTo", "")[:80],
        "observations": data.get("observations", ""),
        "amount_paid": money(amount_paid),
        "payment_status": data.get("paymentStatus") or (
            Order.PAYMENT_PAID if amount_paid >= total and total > 0 else Order.PAYMENT_PARTIAL if amount_paid > 0 else Order.PAYMENT_PENDING
        ),
    }
    if order:
        for key, value in defaults.items():
            setattr(order, key, value)
        order.save()
        order.items.all().delete()
    else:
        order = Order.objects.create(**defaults)
        if not frontend_id:
            order.quote_number = f"P{order.id:03d}"
            order.save(update_fields=["quote_number"])

    for item in items:
        dish_id = str(item.get("dishId", "")).removeprefix("d")
        product = Product.objects.filter(id=dish_id).first() if dish_id.isdigit() else None
        OrderItem.objects.create(
            order=order,
            product=product,
            description=(item.get("name") or "Producto")[:200],
            quantity=max(int(item.get("quantity", 1) or 1), 1),
            unit_price=money(item.get("price", 0)),
            tax_rate=Decimal("0.00"),
        )
    return order


def product_summary(orders):
    products = {}
    for order in orders:
        items = list(order.items.all())
        if not items:
            products.setdefault(order.name, {"name": order.name, "quantity": 0, "revenue": Decimal("0.00")})
            products[order.name]["quantity"] += 1
            products[order.name]["revenue"] += order.price
            continue
        for item in items:
            products.setdefault(item.description, {"name": item.description, "quantity": 0, "revenue": Decimal("0.00")})
            products[item.description]["quantity"] += item.quantity
            products[item.description]["revenue"] += item.subtotal
    return [
        {"name": item["name"], "quantity": item["quantity"], "revenue": float(money(item["revenue"]))}
        for item in sorted(products.values(), key=lambda data: (-data["quantity"], -data["revenue"]))
    ]


def payroll_payload(payroll):
    orders = list(payroll.orders.prefetch_related("items", "payments"))
    projected = sum((order.total_amount for order in orders), Decimal("0.00"))
    collected = sum((order.amount_paid for order in orders), Decimal("0.00"))
    pending = projected - collected
    latest_order_at = max((order.created_at for order in orders), default=None)
    automatic_at = latest_order_at + timedelta(hours=24) if latest_order_at else None
    payload = {
        "id": payroll.id,
        "date": payroll.date.isoformat(),
        "created_at": payroll.created_at.isoformat(),
        "updated_at": payroll.updated_at.isoformat(),
        "automatic_at": automatic_at.isoformat() if automatic_at else "",
        "is_automatic": bool(automatic_at and timezone.now() >= automatic_at),
        "projected_total": float(projected),
        "collected_total": float(collected),
        "pending_total": float(pending),
        "gross_profit": float(projected),
        "products_sold": product_summary(orders),
        "orders": [order_payload(order) for order in orders],
    }
    write_daily_json_snapshot(payload)
    return payload


def write_daily_json_snapshot(payload):
    snapshot_dir = settings.BASE_DIR / "data" / "daily_sales"
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    snapshot_path = snapshot_dir / f"{payload['date']}.json"
    snapshot_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def build_xlsx(rows):
    def col_name(index):
        name = ""
        while index:
            index, rem = divmod(index - 1, 26)
            name = chr(65 + rem) + name
        return name

    row_xml = []
    for row_index, row in enumerate(rows, start=1):
        cells = []
        for col_index, value in enumerate(row, start=1):
            ref = f"{col_name(col_index)}{row_index}"
            if isinstance(value, (int, float, Decimal)):
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
            else:
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>')
        row_xml.append(f'<row r="{row_index}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(row_xml)}</sheetData></worksheet>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Reporte diario" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '</Relationships>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '</Types>'
    )

    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as workbook:
        workbook.writestr("[Content_Types].xml", content_types)
        workbook.writestr("_rels/.rels", rels)
        workbook.writestr("xl/workbook.xml", workbook_xml)
        workbook.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        workbook.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    buffer.seek(0)
    return buffer


def products_by_role(request, role_name):
    role = get_object_or_404(Role, name=role_name)
    products = role.products.all()
    return render(request, "products_list.html", {"role": role, "products": products})


@login_required
def add_product(request):
    if request.method == "POST":
        form = ProductForm(request.POST)
        if form.is_valid():
            form.save()
            return redirect("products_by_role", role_name=form.cleaned_data["role"].name)
    else:
        form = ProductForm()
    return render(request, "product_form.html", {"form": form})


@login_required
def create_order(request):
    if request.method == "POST":
        form = OrderForm(request.POST)
        if form.is_valid():
            order = form.save(commit=False)
            order.created_by = request.user
            order.save()
            return redirect("orders_list")
    else:
        form = OrderForm()
    return render(request, "order_form.html", {"form": form})


def orders_list(request):
    orders = Order.objects.all().order_by("-created_at")
    return render(request, "orders_list.html", {"orders": orders})


def api_orders(request):
    orders = Order.objects.prefetch_related("items", "payments").all()
    return JsonResponse({"orders": [frontend_order_payload(order) for order in orders]})


@csrf_exempt
@require_http_methods(["POST"])
def api_order_save(request):
    data = json.loads(request.body or "{}")
    order = sync_order_from_payload(data)
    return JsonResponse(frontend_order_payload(order))


@csrf_exempt
@require_http_methods(["DELETE"])
def api_order_delete(request, frontend_id):
    order = order_lookup(frontend_id)
    if not order:
        return JsonResponse({"error": "Pedido no encontrado."}, status=404)
    order.delete()
    return JsonResponse({"deleted": frontend_id})


@csrf_exempt
@require_http_methods(["POST"])
def api_assign_route(request):
    data = json.loads(request.body or "{}")
    route = str(data.get("route") or "")[:120]
    worker_id = str(data.get("workerId") or "")[:80]
    order_ids = data.get("orderIds") or []
    updated = []
    for frontend_id in order_ids:
        order = order_lookup(frontend_id)
        if order:
            order.route = route
            order.assigned_to = worker_id
            order.save(update_fields=["route", "assigned_to"])
            updated.append(frontend_order_payload(order))
    WorkerProfile.objects.filter(external_id=worker_id).update(route=route)
    return JsonResponse({"orders": updated})


def api_products(request):
    products = Product.objects.select_related("role").all().order_by("role__name", "name")
    return JsonResponse({"products": [product_payload(product) for product in products]})


@csrf_exempt
@require_http_methods(["POST"])
def api_product_save(request):
    data = json.loads(request.body or "{}")
    role, _ = Role.objects.get_or_create(name=(data.get("category") or "Restaurante")[:100])
    product_id = str(data.get("id") or "").removeprefix("d")
    product = Product.objects.filter(id=product_id).first() if product_id.isdigit() else None
    if product:
        product.name = (data.get("name") or product.name)[:200]
        product.price = money(data.get("price", product.price))
        product.role = role
        product.save()
    else:
        product = Product.objects.create(
            name=(data.get("name") or "Producto")[:200],
            price=money(data.get("price", 0)),
            role=role,
        )
    changed_orders = {}
    for item in OrderItem.objects.select_related("order").filter(product=product):
        item.description = product.name
        item.unit_price = product.price
        item.save(update_fields=["description", "unit_price"])
        changed_orders[item.order_id] = item.order
    for order in Order.objects.filter(product=product, items__isnull=True):
        order.name = product.name
        changed_orders[order.id] = order
    for order in changed_orders.values():
        total = sum((item.quantity * item.unit_price for item in order.items.all()), Decimal("0.00"))
        order.price = money(total or product.price)
        order.amount_paid = min(order.amount_paid, order.price)
        order.payment_status = (
            Order.PAYMENT_PAID if order.amount_paid >= order.price and order.price > 0
            else Order.PAYMENT_PARTIAL if order.amount_paid > 0
            else Order.PAYMENT_PENDING
        )
        order.save(update_fields=["name", "price", "amount_paid", "payment_status"])
    return JsonResponse(product_payload(product))


@csrf_exempt
@require_http_methods(["DELETE"])
def api_product_delete(request, product_id):
    pk = str(product_id).removeprefix("d")
    product = Product.objects.filter(id=pk).first() if pk.isdigit() else None
    if not product:
        return JsonResponse({"error": "Producto no encontrado."}, status=404)
    product.delete()
    return JsonResponse({"deleted": product_id})


def api_workers(request):
    workers = WorkerProfile.objects.filter(active=True)
    return JsonResponse({"workers": [worker_payload(worker) for worker in workers]})


@csrf_exempt
@require_http_methods(["POST"])
def api_worker_save(request):
    data = json.loads(request.body or "{}")
    external_id = str(data.get("id") or f"u{int(timezone.now().timestamp() * 1000)}")
    worker, _ = WorkerProfile.objects.update_or_create(
        external_id=external_id,
        defaults={
            "name": (data.get("name") or "")[:120],
            "username": (data.get("username") or external_id)[:80],
            "password": (data.get("password") or "")[:120],
            "role": data.get("role") or "trabajador",
            "route": (data.get("route") or "")[:120],
            "phone": (data.get("phone") or "")[:10],
            "email": data.get("email") or "",
            "document_id": (data.get("documentId") or "")[:10],
            "permissions": data.get("permissions") or [],
            "active": True,
        },
    )
    return JsonResponse(worker_payload(worker))


@csrf_exempt
@require_http_methods(["DELETE"])
def api_worker_delete(request, worker_id):
    WorkerProfile.objects.filter(external_id=worker_id).update(active=False)
    return JsonResponse({"deleted": worker_id})


def api_petty_cash(request):
    loans = PettyCashLoan.objects.prefetch_related("payments").all()
    return JsonResponse({"loans": [petty_cash_payload(loan) for loan in loans]})


@csrf_exempt
@require_http_methods(["POST"])
def api_petty_cash_save(request):
    data = json.loads(request.body or "{}")
    external_id = str(data.get("id") or f"pc{int(timezone.now().timestamp() * 1000)}")
    loan = PettyCashLoan.objects.create(
        external_id=external_id,
        worker_id=data.get("workerId") or "",
        worker_name=data.get("workerName") or "",
        amount=money(data.get("amount", 0)),
        amount_paid=money(data.get("amountPaid", 0)),
        reason=data.get("reason") or "",
    )
    return JsonResponse(petty_cash_payload(loan))


@csrf_exempt
@require_http_methods(["POST"])
def api_petty_cash_pay(request, loan_id):
    data = json.loads(request.body or "{}")
    loan = get_object_or_404(PettyCashLoan, external_id=loan_id)
    amount = min(money(data.get("amount", 0)), loan.balance_due)
    if amount <= 0:
        return JsonResponse({"error": "El abono debe ser mayor que cero."}, status=400)
    PettyCashPayment.objects.create(
        loan=loan,
        amount=amount,
        worker_id=data.get("workerId") or "",
        worker_name=data.get("workerName") or "",
    )
    loan.amount_paid = min(loan.amount_paid + amount, loan.amount)
    loan.save(update_fields=["amount_paid"])
    return JsonResponse(petty_cash_payload(loan))


def api_observations(request):
    orders = Order.objects.prefetch_related("items").exclude(observations="")
    return JsonResponse({"observations": [order_payload(order) for order in orders]})


@login_required
def export_order_pdf(request, order_id):
    order = get_object_or_404(Order, id=order_id)
    buffer = BytesIO()
    p = canvas.Canvas(buffer)
    invoice_number = order.quote_number or f"FAC{order.id:05d}"

    p.setFont("Helvetica-Bold", 18)
    p.drawString(70, 790, "DeliveryJOSE")
    p.setFont("Helvetica", 10)
    p.drawString(70, 776, "JONS Ecuador")
    p.drawRightString(520, 776, f"Fecha: {order.created_at.date()}")
    p.setFont("Helvetica-Bold", 16)
    p.drawString(70, 748, "Factura")
    p.setFont("Helvetica", 10)
    p.drawString(70, 734, f"Factura N°: {invoice_number}")
    p.drawRightString(520, 734, f"Estado: {order.get_payment_status_display()}")

    p.setFont("Helvetica-Bold", 11)
    p.drawString(70, 700, "Datos del cliente")
    p.setFont("Helvetica", 9)
    p.drawString(70, 686, f"Cliente: {order.customer}")
    p.drawString(70, 672, f"Factura a: {order.billing_address}")
    p.drawString(70, 658, f"Envío a: {order.delivery_address or order.billing_address}")
    p.drawString(70, 644, f"Contacto: {order.contact_name or order.customer}")
    p.drawString(70, 630, f"Ruta: {order.route or 'N/A'}")
    p.drawString(70, 616, f"Tipo de entrega: {order.get_delivery_type_display()}")
    if order.due_date:
        p.drawString(70, 602, f"Fecha de vencimiento: {order.due_date}")

    y = 570
    p.line(70, y, 520, y)
    p.setFont("Helvetica-Bold", 10)
    p.drawString(70, y - 14, "Descripción")
    p.drawRightString(330, y - 14, "Cantidad")
    p.drawRightString(405, y - 14, "Precio")
    p.drawRightString(465, y - 14, "IVA")
    p.drawRightString(520, y - 14, "Importe")
    y -= 34

    subtotal = Decimal("0.00")
    tax_total = Decimal("0.00")
    p.setFont("Helvetica", 9)
    for item in order.items.all():
        subtotal += item.subtotal
        tax_total += item.tax_amount
        p.drawString(70, y, item.description)
        p.drawRightString(330, y, str(item.quantity))
        p.drawRightString(405, y, f"{money(item.unit_price)}")
        p.drawRightString(465, y, f"{money(item.tax_amount)}")
        p.drawRightString(520, y, f"{money(item.total)}")
        y -= 20
    if not order.items.exists():
        subtotal = order.price
        p.drawString(70, y, order.name)
        p.drawRightString(330, y, "1")
        p.drawRightString(405, y, f"{money(order.price)}")
        p.drawRightString(465, y, "0.00")
        p.drawRightString(520, y, f"{money(order.price)}")
        y -= 20

    y -= 10
    p.setFont("Helvetica-Bold", 10)
    p.drawRightString(520, y, f"Subtotal: {money(subtotal)}")
    y -= 16
    p.drawRightString(520, y, f"Total IVA: {money(tax_total)}")
    y -= 16
    p.drawRightString(520, y, f"Total factura: {money(subtotal + tax_total)}")

    p.setFont("Helvetica", 8)
    p.drawString(70, 90, "Términos y condiciones: https://jons.odoo.com/terms")
    p.drawString(70, 78, "Pago aceptado en efectivo o transferencia. Conserva este documento como comprobante.")
    p.showPage()
    p.save()
    buffer.seek(0)
    response = HttpResponse(buffer, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="factura-{invoice_number}.pdf"'
    return response


@login_required
def add_to_payroll(request, order_id):
    order = get_object_or_404(Order, id=order_id)
    today = date.today()
    payroll, created = Payroll.objects.get_or_create(date=today, defaults={"created_by": request.user})
    if not created:
        payroll.updated_by.add(request.user)
    # add payroll item
    PayrollItem.objects.create(payroll=payroll, order=order, name=order.name, price=order.price)
    payroll.save()
    return redirect("payroll_list")


@login_required
def payroll_list(request):
    payrolls = Payroll.objects.all().order_by("-date")
    return render(request, "payroll_list.html", {"payrolls": payrolls})


def api_payroll_list(request):
    cutoff = timezone.now() - timedelta(hours=24)
    for day in Order.objects.dates("created_at", "day", order="DESC"):
        latest_order_at = Order.objects.filter(created_at__date=day).aggregate(latest=Max("created_at"))["latest"]
        if latest_order_at and latest_order_at <= cutoff:
            Payroll.objects.get_or_create(date=day)
    payrolls = Payroll.objects.all().order_by("-date")
    return JsonResponse({"payrolls": [payroll_payload(payroll) for payroll in payrolls]})


def api_payroll_detail(request, payroll_id):
    payroll = get_object_or_404(Payroll, id=payroll_id)
    return JsonResponse(payroll_payload(payroll))


@csrf_exempt
@require_http_methods(["DELETE"])
def api_payroll_delete(request, payroll_id):
    payroll = get_object_or_404(Payroll, id=payroll_id)
    deleted_date = payroll.date.isoformat()
    payroll.delete()
    snapshot_path = settings.BASE_DIR / "data" / "daily_sales" / f"{deleted_date}.json"
    if snapshot_path.exists():
        snapshot_path.unlink()
    return JsonResponse({"deleted": payroll_id, "date": deleted_date})


@csrf_exempt
@require_http_methods(["POST"])
def api_register_payment(request, order_id):
    order = order_lookup(order_id) or get_object_or_404(Order, id=order_id)
    data = json.loads(request.body or "{}")
    amount = data.get("amount")
    if not amount or Decimal(str(amount)) <= 0:
        return JsonResponse({"error": "El abono debe ser mayor que cero."}, status=400)
    order.apply_payment(amount, user=request.user if request.user.is_authenticated else None, note=data.get("note", "Actualizado por contabilidad"))
    payroll, _ = Payroll.objects.get_or_create(
        date=order.created_at.date(),
        defaults={"created_by": request.user if request.user.is_authenticated else None},
    )
    if request.user.is_authenticated:
        payroll.updated_by.add(request.user)
    payroll.save()
    return JsonResponse(frontend_order_payload(order))


@login_required
def export_payroll_pdf(request, payroll_id):
    payroll = get_object_or_404(Payroll, id=payroll_id)
    buffer = BytesIO()
    p = canvas.Canvas(buffer)
    p.setFont("Helvetica-Bold", 16)
    p.drawString(70, 800, f"Nomina diaria: {payroll.date}")
    p.setFont("Helvetica", 9)
    y = 760
    projected = Decimal("0.00")
    collected = Decimal("0.00")
    orders = list(payroll.orders.prefetch_related("items"))
    for order in orders:
        projected += order.total_amount
        collected += order.amount_paid
        p.drawString(70, y, f"#{order.id} {order.customer}")
        p.drawRightString(360, y, f"Total {money(order.total_amount)}")
        p.drawRightString(455, y, f"Abonado {money(order.amount_paid)}")
        p.drawRightString(535, y, f"Saldo {money(order.balance_due)}")
        y -= 20
        if y < 100:
            p.showPage()
            y = 800
    y -= 12
    p.setFont("Helvetica-Bold", 10)
    p.drawString(70, y, "Productos vendidos")
    y -= 16
    p.setFont("Helvetica", 9)
    for product in product_summary(orders):
        p.drawString(70, y, product["name"])
        p.drawRightString(360, y, f"Cantidad {product['quantity']}")
        p.drawRightString(535, y, f"Ganancia bruta {money(product['revenue'])}")
        y -= 18
        if y < 100:
            p.showPage()
            y = 800
    p.setFont("Helvetica-Bold", 10)
    p.drawString(70, y - 20, f"Ganancia bruta: {money(projected)}")
    p.drawString(220, y - 20, f"Recaudado: {money(collected)}")
    p.drawString(370, y - 20, f"Pendiente: {money(projected - collected)}")
    p.setFont("Helvetica", 8)
    p.drawString(70, y - 42, f"Generado/actualizado: {payroll.updated_at}")
    p.showPage()
    p.save()
    buffer.seek(0)
    response = HttpResponse(buffer, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="nomina-{payroll.date}.pdf"'
    return response


@login_required
def export_payroll_excel(request, payroll_id):
    payroll = get_object_or_404(Payroll, id=payroll_id)
    rows = [[
        "Fecha", "Pedido", "Cliente", "Direccion", "Ruta", "Total", "Abonado",
        "Saldo", "Estado", "Observaciones",
    ]]
    for order in payroll.orders.prefetch_related("items"):
        rows.append([
            payroll.date.isoformat(),
            order.quote_number or f"S{order.id:05d}",
            order.customer,
            order.delivery_address or order.billing_address,
            order.route,
            money(order.total_amount),
            money(order.amount_paid),
            money(order.balance_due),
            order.get_payment_status_display(),
            order.observations,
        ])
    rows.append(["", "", "", "", "Totales", money(payroll.projected_total), money(payroll.collected_total), money(payroll.pending_total), "", ""])
    rows.append(["", "", "", "", "", "", "", "", "", ""])
    rows.append(["Productos vendidos", "Cantidad", "Ganancia bruta", "", "", "", "", "", "", ""])
    for product in product_summary(list(payroll.orders.prefetch_related("items"))):
        rows.append([product["name"], product["quantity"], money(product["revenue"]), "", "", "", "", "", "", ""])
    workbook = build_xlsx(rows)
    response = HttpResponse(
        workbook.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response["Content-Disposition"] = f'attachment; filename="nomina-{payroll.date}.xlsx"'
    return response
    return response
