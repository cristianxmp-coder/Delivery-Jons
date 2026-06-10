# Generated for accounting, invoice, observation and payment workflows.

from decimal import Decimal
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def create_order_items_from_existing_orders(apps, schema_editor):
    Order = apps.get_model("core", "Order")
    OrderItem = apps.get_model("core", "OrderItem")
    for order in Order.objects.all():
        if not OrderItem.objects.filter(order=order).exists():
            OrderItem.objects.create(
                order=order,
                product=order.product,
                description=order.name,
                quantity=1,
                unit_price=order.price,
                tax_rate=Decimal("0.00"),
            )


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="amount_paid",
            field=models.DecimalField(decimal_places=2, default=Decimal("0.00"), max_digits=10),
        ),
        migrations.AddField(
            model_name="order",
            name="billing_address",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="order",
            name="client_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="order",
            name="contact_name",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="order",
            name="delivery_address",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="order",
            name="delivery_type",
            field=models.CharField(choices=[("delivery", "Entrega a domicilio"), ("pickup", "Pasa dejando")], default="delivery", max_length=20),
        ),
        migrations.AddField(
            model_name="order",
            name="due_date",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="order",
            name="observations",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="order",
            name="payment_status",
            field=models.CharField(choices=[("unpaid", "Pendiente"), ("partial", "Parcial"), ("paid", "Pagado")], default="unpaid", max_length=20),
        ),
        migrations.AddField(
            model_name="order",
            name="quote_number",
            field=models.CharField(blank=True, max_length=30),
        ),
        migrations.AddField(
            model_name="order",
            name="route",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="order",
            name="tax_rate",
            field=models.DecimalField(decimal_places=2, default=Decimal("15.00"), max_digits=5),
        ),
        migrations.AlterModelOptions(
            name="order",
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="OrderItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("description", models.CharField(max_length=200)),
                ("quantity", models.PositiveIntegerField(default=1)),
                ("unit_price", models.DecimalField(decimal_places=2, max_digits=10)),
                ("tax_rate", models.DecimalField(decimal_places=2, default=Decimal("15.00"), max_digits=5)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="items", to="core.order")),
                ("product", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to="core.product")),
            ],
        ),
        migrations.CreateModel(
            name="PaymentRecord",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("amount", models.DecimalField(decimal_places=2, max_digits=10)),
                ("note", models.CharField(blank=True, max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="payments", to="core.order")),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.RunPython(create_order_items_from_existing_orders, migrations.RunPython.noop),
    ]
