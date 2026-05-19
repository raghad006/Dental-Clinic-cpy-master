"""
Django management command to sync pharmacy orders with Firebase.
Run periodically via cron or scheduler to keep prescription statuses updated.
"""
from django.core.management.base import BaseCommand
from medical_records.firebase_service import (
    get_all_pending_orders,
    sync_prescription_with_pharmacy,
    bulk_sync_pharmacy_status
)


class Command(BaseCommand):
    help = 'Sync prescription statuses with Firebase Pharmacy system'

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Show what would be synced without making changes',
        )
        parser.add_argument(
            '--verbose',
            action='store_true',
            help='Show detailed output for each prescription',
        )

    def handle(self, *args, **options):
        dry_run = options['dry_run']
        verbose = options['verbose']
        
        if dry_run:
            self.stdout.write(self.style.WARNING('Running in DRY-RUN mode - no changes will be made'))
        
        self.stdout.write(self.style.SUCCESS('Starting pharmacy status sync...'))
        
        # Get all pending prescriptions
        pending_orders = get_all_pending_orders()
        total = pending_orders.count()
        
        self.stdout.write(f'Found {total} pending prescriptions to check')
        
        if total == 0:
            self.stdout.write(self.style.SUCCESS('No pending orders to sync'))
            return
        
        success_count = 0
        failed_count = 0
        errors = []
        
        for prescription in pending_orders:
            if verbose:
                self.stdout.write(f'Checking prescription #{prescription.id}...')
            
            if not dry_run:
                result = sync_prescription_with_pharmacy(prescription)
                
                if result.get('success'):
                    success_count += 1
                    if verbose:
                        self.stdout.write(
                            f'  ✓ Prescription #{prescription.id}: {result.get("status")}'
                        )
                else:
                    failed_count += 1
                    error_msg = result.get('error', 'Unknown error')
                    errors.append({
                        'prescription_id': prescription.id,
                        'error': error_msg
                    })
                    if verbose:
                        self.stdout.write(
                            f'  ✗ Prescription #{prescription.id}: {error_msg}'
                        )
        
        # Summary output
        self.stdout.write('')
        self.stdout.write(self.style.SUCCESS('=' * 50))
        self.stdout.write(self.style.SUCCESS('SYNC COMPLETE'))
        self.stdout.write(self.style.SUCCESS('=' * 50))
        self.stdout.write(f'Total checked: {total}')
        self.stdout.write(self.style.SUCCESS(f'Successfully synced: {success_count}'))
        
        if failed_count > 0:
            self.stdout.write(self.style.ERROR(f'Failed: {failed_count}'))
        
        if errors and verbose:
            self.stdout.write('')
            self.stdout.write(self.style.ERROR('Errors:'))
            for error in errors:
                self.stdout.write(f'  - Prescription #{error["prescription_id"]}: {error["error"]}')
        
        # Exit with error code if any failures
        if failed_count > 0:
            self.stdout.write(self.style.WARNING(f'\n{failed_count} prescriptions could not be synced.'))
            self.stdout.write('This may indicate Firebase connectivity issues.')