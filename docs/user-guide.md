# Using ClassLedger

## Your first class

Set your name and payment instructions in **Settings**. These are copied into new documents. Existing documents keep the details they were created with.

In **Students**, add a family and its parent contact. Set its rate, whether that rate is hourly or per lesson, invoice frequency, and payment terms. Then add the student or students who belong to that family. The rate is charged per student, including when several students share a lesson.

**Schedule** creates a weekly class. Choose the day, start date, time, length, and students. Upcoming sessions appear four weeks ahead. On reopening the app, any missed sessions since the schedule's start are also created so you can record or cancel them. Editing a schedule changes future scheduled sessions; completed lessons keep their history. Stopping and restarting a schedule preserves explicitly cancelled lessons.

## After a lesson

Open a scheduled lesson or choose **Record lesson**. Set its status to **Completed**, confirm its duration and attendance, and write a short shared summary. Record each student's progress, practice needs, and next steps.

Use the private class or student notes for information that should remain in the app. They are excluded from report generation, PDFs, and copied email text.

Absent or excused attendance turns billing off for that student by default. You can choose **Billable** if your arrangement requires payment for that absence. A cancelled class is not invoiced. To record a make-up, select the earlier missed or cancelled class and review its billing: leave the replacement unbilled if it was already paid for. Linking a make-up does not automatically issue a credit or change an earlier invoice.

Existing lessons keep their recorded rates when a family's default rate changes. A lesson that appears on an active invoice has its financial details locked. Its teaching notes remain editable.

## Monthly parent reports

Select **Parent report**, choose a student, and confirm the dates. The previous calendar month is selected by default. For a single-class report, set both dates to that class's date.

The report includes attended, completed classes in the selected period. A personal message can introduce the month, explain your approach, or address the parents directly. It appears above the lesson content. This message and all generated report sections can be edited in the preview before sending.

Save edits before exporting. Empty progress or next-step sections are omitted from the PDF. Long content continues across pages with page numbering and embedded fonts. The preview displays the same text and styling in a continuous view; the exported PDF is paginated for Letter paper.

The report is a saved copy: editing lesson notes later does not change it. Open an unsent report to edit that copy. An identical student/date range cannot be generated twice while its earlier report is active. Void an obsolete report if you need to regenerate it from current lesson notes.

**Export PDF** saves the document to a location you choose. **Copy email** copies a recipient, subject, and short message. Paste these into your email app and attach the PDF. Once you have sent it, use **Mark sent**. **Undo sent** corrects an accidentally recorded sent status. ClassLedger does not send email automatically.

## Invoices and payments

An invoice includes uninvoiced, billable participants in completed lessons within its date range. Hourly charges use the recorded duration and round each line to the nearest cent. Per-lesson charges use the recorded session rate.

Credits reduce the subtotal before any configured tax. Tax defaults to zero; set the tax label and percentage yourself if applicable. Invoice numbers are sequential and are not reused after voiding. A student/lesson pair can only appear on one active invoice.

Before sending an invoice, you can edit its due date, credit, and note. Export it, send it through your email app, and mark it sent. Record partial or full payments with the actual date and an optional reference. The balance is calculated from these records. An overpayment is rejected; this app does not maintain an overpayment wallet.

To correct billed lesson details, remove any incorrectly entered payment records, void the invoice with a reason, edit the lesson, and create a replacement. Voided invoices remain visible when **Show voided documents** is selected. Removing a payment record only changes ClassLedger's bookkeeping; it does not reverse an actual payment.

## Reminders

**To finish** is part of the main screen. It includes overdue scheduled classes, missing class summaries, monthly reports, due invoice preparation, unsent documents, and overdue balances.

Monthly report reminders begin on the configured day of the following month. The default is day 1. Monthly invoice preparation becomes due in the following month; per-lesson billing becomes due when a billable lesson is completed. A generated report moves to the unsent-document queue until marked sent.

Click the clock to snooze an item for 24 hours. Snoozes survive restarts. Resume a snoozed item early through the expandable snoozed list. Completing the associated work removes the reminder.

With desktop reminders enabled, closing the window keeps the app running in the Windows system tray. Click its tray icon to reopen it, or right-click the icon and choose **Quit** to exit. Enable **Start ClassLedger when I sign in** if you want reminders to run after signing in. Missed work is checked at startup and after waking from sleep. Reminders cannot display while the computer is off or the app has been quit. Windows may suppress notifications through its own settings.

## Backups and updates

SQLite stores your records in the ClassLedger folder in your Windows roaming app-data directory. **Settings → Open data folder** opens the exact location.

After every successful change, the app refreshes that day's automatic backup in the `backups` directory. It keeps the most recent 30 daily backups. **Save backup** creates an additional copy wherever you choose, such as an external drive. Local backups on the same drive do not protect against drive failure.

**Restore backup** first validates the selected file, asks before replacing the current records, and saves a `before-restore-...sqlite` safety copy in the data folder. If you chose the wrong backup, restore that safety copy. A corrupt or unsupported backup is rejected without replacing the current records.

Run a newer installer to update the app. Installation and uninstallation do not remove your data. Do not copy an open working database manually; use **Save backup** to create a consistent copy.

Archived students remain in reports, invoices, and historical lessons. Stop their active schedules before archiving them. Students with lesson history cannot be moved between families; create a new student record for a new billing relationship.
