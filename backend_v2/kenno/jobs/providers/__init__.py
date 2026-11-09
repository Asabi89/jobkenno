"""Registre des 18 fournisseurs d'offres."""
from .ats import Ashby, Greenhouse, Lever, Recruitee, SmartRecruiters, Teamtailor, Workable
from .base import NotConfigured, Provider, ProviderError, RawJob
from .france import Adzuna, FranceTravail, Jooble
from .remote import Arbeitnow, Himalayas, Jobicy, RemoteOK, Remotive, TheMuse, WeWorkRemotely, WorkingNomads

CONNECTORS = {c.code: c for c in (
    FranceTravail, Adzuna, Jooble,
    Arbeitnow, Remotive, RemoteOK, Jobicy, Himalayas, WorkingNomads, WeWorkRemotely, TheMuse,
    Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee, Teamtailor,
)}

__all__ = ['CONNECTORS', 'NotConfigured', 'Provider', 'ProviderError', 'RawJob']
