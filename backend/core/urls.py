from django.urls import path
from . import views

urlpatterns = [
    path("products/<str:role_name>/", views.products_by_role, name="products_by_role"),
    path("products/add/", views.add_product, name="add_product"),
    path("orders/", views.orders_list, name="orders_list"),
    path("api/orders/", views.api_orders, name="api_orders"),
    path("api/orders/save/", views.api_order_save, name="api_order_save"),
    path("api/orders/<str:frontend_id>/delete/", views.api_order_delete, name="api_order_delete"),
    path("api/assign-route/", views.api_assign_route, name="api_assign_route"),
    path("api/products/", views.api_products, name="api_products"),
    path("api/products/save/", views.api_product_save, name="api_product_save"),
    path("api/products/<str:product_id>/delete/", views.api_product_delete, name="api_product_delete"),
    path("api/workers/", views.api_workers, name="api_workers"),
    path("api/workers/save/", views.api_worker_save, name="api_worker_save"),
    path("api/workers/<str:worker_id>/delete/", views.api_worker_delete, name="api_worker_delete"),
    path("api/petty-cash/", views.api_petty_cash, name="api_petty_cash"),
    path("api/petty-cash/save/", views.api_petty_cash_save, name="api_petty_cash_save"),
    path("api/petty-cash/<str:loan_id>/payments/", views.api_petty_cash_pay, name="api_petty_cash_pay"),
    path("api/observations/", views.api_observations, name="api_observations"),
    path("orders/add/", views.create_order, name="create_order"),
    path("orders/<int:order_id>/export_pdf/", views.export_order_pdf, name="export_order_pdf"),
    path("orders/<int:order_id>/add_to_payroll/", views.add_to_payroll, name="add_to_payroll"),
    path("api/orders/<str:order_id>/payments/", views.api_register_payment, name="api_register_payment"),
    
    path("payroll/", views.payroll_list, name="payroll_list"),
    path("api/payroll/", views.api_payroll_list, name="api_payroll_list"),
    path("api/payroll/<int:payroll_id>/", views.api_payroll_detail, name="api_payroll_detail"),
    path("api/payroll/<int:payroll_id>/delete/", views.api_payroll_delete, name="api_payroll_delete"),
    path("payroll/<int:payroll_id>/export_pdf/", views.export_payroll_pdf, name="export_payroll_pdf"),
    path("payroll/<int:payroll_id>/export_excel/", views.export_payroll_excel, name="export_payroll_excel"),
]
