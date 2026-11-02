from rest_framework.pagination import PageNumberPagination


class Pagination(PageNumberPagination):
    """Pagination standard : `?page=` et `?page_size=` (max 100). Réponse {count, next, previous, results}."""
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100
