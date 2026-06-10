from django.contrib import admin
from .models import (
    Role,
    Product,
    Order,
    OrderItem,
    PaymentRecord,
    Payroll,
    PayrollItem,
    WorkerProfile,
    PettyCashLoan,
    PettyCashPayment,
)


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ("name",)
    filter_horizontal = ("users",)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "price", "role")
    list_filter = ("role",)
    search_fields = ("name", "role__name")


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ("unit_price",)


class PaymentRecordInline(admin.TabularInline):
    model = PaymentRecord
    extra = 0
    readonly_fields = ("created_at",)


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("customer", "quote_number", "price", "amount_paid", "payment_status", "route", "created_by", "created_at")
    list_filter = ("payment_status", "delivery_type", "route", "created_at")
    search_fields = ("name", "client_name", "quote_number", "billing_address", "delivery_address", "observations")
    inlines = (OrderItemInline, PaymentRecordInline)


@admin.register(PaymentRecord)
class PaymentRecordAdmin(admin.ModelAdmin):
    list_display = ("order", "amount", "created_by", "created_at")
    list_filter = ("created_at",)
    search_fields = ("order__name", "order__client_name", "note")


class PayrollItemInline(admin.TabularInline):
    model = PayrollItem
    extra = 0


@admin.register(Payroll)
class PayrollAdmin(admin.ModelAdmin):
    list_display = ("date", "projected_total", "collected_total", "pending_total", "created_at", "created_by")
    inlines = (PayrollItemInline,)


@admin.register(WorkerProfile)
class WorkerProfileAdmin(admin.ModelAdmin):
    list_display = ("name", "username", "role", "route", "phone", "email", "active")
    list_filter = ("role", "active")
    search_fields = ("name", "username", "phone", "email", "document_id")


class PettyCashPaymentInline(admin.TabularInline):
    model = PettyCashPayment
    extra = 0
    readonly_fields = ("created_at",)


@admin.register(PettyCashLoan)
class PettyCashLoanAdmin(admin.ModelAdmin):
    list_display = ("worker_name", "amount", "amount_paid", "balance_due", "reason", "created_at")
    search_fields = ("worker_name", "worker_id", "reason")
    inlines = (PettyCashPaymentInline,)
