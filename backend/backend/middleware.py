from django.http import HttpResponse


class LocalApiCorsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/core/api/") and request.method == "OPTIONS":
            response = HttpResponse()
        else:
            response = self.get_response(request)

        if request.path.startswith("/core/api/"):
            origin = request.headers.get("Origin", "")
            if origin in {"http://127.0.0.1:5173", "http://localhost:5173"}:
                response["Access-Control-Allow-Origin"] = origin
            response["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
            response["Access-Control-Allow-Headers"] = "Content-Type"
        return response
