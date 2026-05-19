# fhir/resources/__init__.py
# Individual FHIR R4 resource mapper modules.
# Each module exposes a single `to_fhir()` function that accepts a Django model
# instance and returns a plain Python dict representing the FHIR resource.
