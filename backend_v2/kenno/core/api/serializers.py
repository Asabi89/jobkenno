"""Sérialiseurs de base : un champ inconnu est une erreur (fin des pertes silencieuses)."""
from rest_framework import serializers


class StrictMixin:
    """Refuse en écriture tout champ qui n'est pas déclaré (ou qui est en lecture seule)."""

    def to_internal_value(self, data):
        if hasattr(data, 'keys'):
            writable = {name for name, f in self.fields.items() if not f.read_only}
            unknown = sorted(set(data.keys()) - writable)
            if unknown:
                raise serializers.ValidationError(
                    {name: ['Champ inconnu ou non modifiable.'] for name in unknown})
        return super().to_internal_value(data)


class StrictSerializer(StrictMixin, serializers.Serializer):
    pass


class StrictModelSerializer(StrictMixin, serializers.ModelSerializer):
    pass
