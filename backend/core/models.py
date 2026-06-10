from django.db import models
from django.conf import settings
from decimal import Decimal


class Role(models.Model):
    name = models.CharField(max_length=100, unique=True)
    users = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="roles", blank=True)

    def __str__(self):
        return self.name


class Product(models.Model):
    name = models.CharField(max_length=200)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name="products")

    def __str__(self):
        return f"{self.name} ({self.role})"


class Order(models.Model):
    PAYMENT_PENDING = "unpaid"
    PAYMENT_PARTIAL = "partial"
    PAYMENT_PAID = "paid"
    PAYMENT_STATUS_CHOICES = [
        (PAYMENT_PENDING, "Pendiente"),
        (PAYMENT_PARTIAL, "Parcial"),
        (PAYMENT_PAID, "Pagado"),
    ]

    DELIVERY_HOME = "delivery"
    DELIVERY_PICKUP = "pickup"
    DELIVERY_TYPE_CHOICES = [
        (DELIVERY_HOME, "Entrega a domicilio"),
        (DELIVERY_PICKUP, "Pasa dejando"),
    ]

    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True, blank=True)
    name = models.CharField(max_length=200)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    client_name = models.CharField(max_length=200, blank=True)
    client_phone = models.CharField(max_length=20, blank=True)
    billing_address = models.CharField(max_length=255, blank=True)
    delivery_address = models.CharField(max_length=255, blank=True)
    contact_name = models.CharField(max_length=200, blank=True)
    route = models.CharField(max_length=120, blank=True)
    assigned_to = models.CharField(max_length=80, blank=True)
    delivery_type = models.CharField(max_length=20, choices=DELIVERY_TYPE_CHOICES, default=DELIVERY_HOME)
    observations = models.TextField(blank=True)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    payment_status = models.CharField(max_length=20, choices=PAYMENT_STATUS_CHOICES, default=PAYMENT_PENDING)
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("15.00"))
    quote_number = models.CharField(max_length=30, blank=True)
    due_date = models.DateField(null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Order {self.name} - {self.price}"

    @property
    def customer(self):
        return self.client_name or self.name

    @property
    def total_amount(self):
        line_total = sum((item.total for item in self.items.all()), Decimal("0.00"))
        return line_total or self.price

    @property
    def balance_due(self):
        return max(self.total_amount - self.amount_paid, Decimal("0.00"))

    @property
    def has_observations(self):
        return bool(self.observations.strip())

    def apply_payment(self, amount, user=None, note=""):
        amount = Decimal(str(amount))
        payment = self.payments.create(amount=amount, created_by=user, note=note)
        self.amount_paid = min(self.amount_paid + amount, self.total_amount)
        self.payment_status = self.PAYMENT_PAID if self.balance_due == 0 else self.PAYMENT_PARTIAL
        self.save(update_fields=["amount_paid", "payment_status"])
        return payment


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True, blank=True)
    description = models.CharField(max_length=200)
    quantity = models.PositiveIntegerField(default=1)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("15.00"))

    @property
    def subtotal(self):
        return self.quantity * self.unit_price

    @property
    def tax_amount(self):
        return self.subtotal * (self.tax_rate / Decimal("100"))

    @property
    def total(self):
        return self.subtotal + self.tax_amount

    def __str__(self):
        return f"{self.description} x {self.quantity}"


class PaymentRecord(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.order.customer} - {self.amount}"


class Payroll(models.Model):
    date = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="created_payrolls")
    updated_by = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="updated_payrolls", blank=True)

    class Meta:
        unique_together = ("date",)
        ordering = ["-date"]

    def __str__(self):
        return f"Payroll {self.date}"

    @property
    def orders(self):
        return Order.objects.filter(created_at__date=self.date)

    @property
    def projected_total(self):
        return sum((order.total_amount for order in self.orders), Decimal("0.00"))

    @property
    def collected_total(self):
        return sum((order.amount_paid for order in self.orders), Decimal("0.00"))

    @property
    def pending_total(self):
        return self.projected_total - self.collected_total


class PayrollItem(models.Model):
    payroll = models.ForeignKey(Payroll, on_delete=models.CASCADE, related_name="items")
    order = models.ForeignKey(Order, on_delete=models.SET_NULL, null=True, blank=True)
    name = models.CharField(max_length=200)
    price = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        return f"{self.name} - {self.price}"


class WorkerProfile(models.Model):
    ROLE_CHOICES = [
        ("trabajador", "Trabajador"),
        ("gestor_pedidos", "Gestion de Pedidos"),
        ("comedor", "Comedor"),
        ("contable", "Contable"),
    ]

    external_id = models.CharField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    username = models.CharField(max_length=80, unique=True)
    password = models.CharField(max_length=120)
    role = models.CharField(max_length=30, choices=ROLE_CHOICES)
    route = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=10)
    email = models.EmailField()
    document_id = models.CharField(max_length=10)
    permissions = models.JSONField(default=list, blank=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class PettyCashLoan(models.Model):
    external_id = models.CharField(max_length=80, unique=True)
    worker_id = models.CharField(max_length=80)
    worker_name = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    reason = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def balance_due(self):
        return max(self.amount - self.amount_paid, Decimal("0.00"))

    def __str__(self):
        return f"{self.worker_name} - {self.balance_due}"


class PettyCashPayment(models.Model):
    loan = models.ForeignKey(PettyCashLoan, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    worker_id = models.CharField(max_length=80, blank=True)
    worker_name = models.CharField(max_length=120, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"{self.loan.worker_name} - {self.amount}"
