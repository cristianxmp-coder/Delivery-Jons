from django import forms
from .models import Product, Order


class OrderForm(forms.ModelForm):
    class Meta:
        model = Order
        fields = [
            "product",
            "name",
            "price",
            "client_name",
            "billing_address",
            "delivery_address",
            "contact_name",
            "route",
            "delivery_type",
            "observations",
            "amount_paid",
            "payment_status",
            "quote_number",
            "due_date",
        ]


class ProductForm(forms.ModelForm):
    class Meta:
        model = Product
        fields = ["name", "price", "role"]
