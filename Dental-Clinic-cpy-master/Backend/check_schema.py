import sqlite3
conn = sqlite3.connect('db.sqlite3')
cursor = conn.cursor()
cursor.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='medical_records_prescriptionitem'")
result = cursor.fetchone()
if result:
    print('PrescriptionItem Table Schema:')
    print(result[0])
else:
    print('Table not found')
conn.close()
