from decimal import Decimal

from django.core.management.base import BaseCommand

from core.models import Order, OrderItem, PettyCashLoan, Product, Role, WorkerProfile


WORKERS = [
    ("u2", "Maria Garcia", "gestor1", "gestor123", "gestor_pedidos", "", "0990000002", "gestor@deliveryjose.local", "0102030405", ["dashboard", "pedidos", "restaurante", "asignar_recorrido"]),
    ("u3", "Juan Perez", "trab1", "trab123", "trabajador", "Recorrido 1", "0990000003", "juan@deliveryjose.local", "0102030406", ["dashboard", "mi_ruta", "caja_chica"]),
    ("u4", "Ana Lopez", "trab2", "trab456", "trabajador", "Recorrido 2", "0990000004", "ana@deliveryjose.local", "0102030407", ["dashboard", "mi_ruta", "caja_chica"]),
    ("u5", "Luis Comedor", "comedor1", "com123", "comedor", "", "0990000005", "comedor@deliveryjose.local", "0102030408", ["dashboard", "comedor", "restaurante"]),
    ("u6", "Rosa Vargas", "conta1", "con123", "contable", "", "0990000006", "conta@deliveryjose.local", "0102030409", ["dashboard", "contable", "nominas", "asignar_recorrido", "caja_chica"]),
]

PRODUCTS = [
    ("Almuerzo", "Arroz con Pollo", Decimal("3500")),
    ("Plato a la carta", "Ensalada Cesar", Decimal("1200")),
    ("Almuerzo", "Bandeja Paisa", Decimal("4500")),
    ("Entrada", "Sopa del Dia", Decimal("2800")),
    ("Bebida", "Jugo Natural", Decimal("800")),
    ("Postre", "Postre del Dia", Decimal("1500")),
]

ORDERS = [
    ("P001", "Roberto Mendez", "Av. Principal 123", "0991111111", "Recorrido 1", "u3", "unpaid", 0, "Sin picante, entregar antes de las 12:30", [("Arroz con Pollo", 2), ("Ensalada Cesar", 1)]),
    ("P002", "Diana Castro", "Calle 5 #45", "0992222222", "Recorrido 1", "u3", "paid", 6100, "", [("Bandeja Paisa", 1), ("Jugo Natural", 2)]),
    ("P003", "Marcos Ruiz", "Barrio Centro #78", "0993333333", "Recorrido 2", "u4", "partial", 2000, "Dejar en porteria", [("Ensalada Cesar", 2), ("Sopa del Dia", 1)]),
    ("P004", "Patricia Vega", "Calle Sur 22", "0994444444", "Recorrido 2", "u4", "unpaid", 0, "Alergica al mani - sin mani en todo el pedido", [("Arroz con Pollo", 1), ("Ensalada Cesar", 1), ("Postre del Dia", 1)]),
    ("P005", "Santiago Mora", "Av. Norte 55", "0995555555", "Recorrido 1", "u3", "unpaid", 0, "", [("Bandeja Paisa", 2), ("Sopa del Dia", 2), ("Jugo Natural", 2)]),
]


class Command(BaseCommand):
    help = "Seed initial DeliveryJOSE data into PostgreSQL."

    def handle(self, *args, **options):
        for external_id, name, username, password, role, route, phone, email, document_id, permissions in WORKERS:
            WorkerProfile.objects.update_or_create(
                external_id=external_id,
                defaults={
                    "name": name,
                    "username": username,
                    "password": password,
                    "role": role,
                    "route": route,
                    "phone": phone,
                    "email": email,
                    "document_id": document_id,
                    "permissions": permissions,
                    "active": True,
                },
            )

        product_by_name = {}
        for category, name, price in PRODUCTS:
            role, _ = Role.objects.get_or_create(name=category)
            product, _ = Product.objects.update_or_create(
                name=name,
                role=role,
                defaults={"price": price},
            )
            product_by_name[name] = product

        for quote, client, address, phone, route, assigned_to, status, paid, observations, items in ORDERS:
            total = sum(product_by_name[name].price * qty for name, qty in items)
            order, _ = Order.objects.update_or_create(
                quote_number=quote,
                defaults={
                    "name": client,
                    "price": total,
                    "client_name": client,
                    "client_phone": phone,
                    "billing_address": address,
                    "delivery_address": address,
                    "contact_name": client,
                    "route": route,
                    "assigned_to": assigned_to,
                    "observations": observations,
                    "amount_paid": Decimal(str(paid)),
                    "payment_status": status,
                },
            )
            order.items.all().delete()
            for product_name, quantity in items:
                product = product_by_name[product_name]
                OrderItem.objects.create(
                    order=order,
                    product=product,
                    description=product.name,
                    quantity=quantity,
                    unit_price=product.price,
                    tax_rate=Decimal("0.00"),
                )

        PettyCashLoan.objects.get_or_create(
            external_id="pc1",
            defaults={
                "worker_id": "u3",
                "worker_name": "Juan Perez",
                "amount": Decimal("12000"),
                "amount_paid": Decimal("4000"),
                "reason": "Cambio para entregas",
            },
        )

        self.stdout.write(self.style.SUCCESS("Initial data seeded."))
