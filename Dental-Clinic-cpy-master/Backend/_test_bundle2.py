import os, json
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'Backend.settings')
import django; django.setup()

from django.test import Client
c = Client()
r = c.get('/api/fhir/Bundle/Appointment/1/')
bundle = json.loads(r.content)

print('status      :', r.status_code)
print('resourceType:', bundle['resourceType'])
print('type        :', bundle['type'])
print('total       :', bundle['total'])
print()
for e in bundle['entry']:
    res = e['resource']
    furl = e.get('fullUrl', '?')
    print(f"  {res['resourceType']:25} id={res.get('id','?')}  fullUrl={furl}")
