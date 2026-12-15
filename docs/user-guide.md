# Using ClassLedger

## Your first class

Set your name and payment instructions in **Settings**. These are copied into new documents. Existing documents keep the details they were created with.

In **Students**, add a family and its parent contact. Set its rate, whether that rate is hourly or per lesson, invoice frequency, and payment terms. Then add the student or students who belong to that family. Each student can have a phone number, Discord handle, and several email addresses. **CC students on emails** is enabled by default in Settings. Only students covered by the selected report or invoice are copied; duplicate addresses and the parent’s address are omitted. The rate is charged per student, including when several students share a lesson.

Open **Classes**, choose **New class**, give it a name, and select its students. A class can include students from different families; each keeps their own family’s rate. Classes do not need a schedule.

Turn on **Weekly schedule** when needed, then set its day, time, length, and dates. Upcoming lessons appear four weeks ahead. Existing weekly schedules become classes automatically. Roster and schedule changes update future scheduled lessons; completed lessons retain their attendance and notes. **Paused** stops future sessions; resuming preserves explicitly cancelled lessons. Removing the weekly schedule removes future scheduled lessons and keeps the class.

Choose **Record lesson** next to a class, or select a **Class** in the lesson editor, to fill its students. If the class has a scheduled lesson today, its **Record lesson** action opens that lesson and selects Completed, avoiding a duplicate. Adjusting the lesson’s students does not change the saved class roster. Right-click a class to edit it, record a lesson, or delete it. Deleting a class removes its future scheduled lessons and preserves completed lessons and saved documents.

## After a lesson

Open a scheduled lesson or choose **Record lesson**. Once its scheduled end time has passed, the editor selects **Completed** automatically, including when you open it from **To finish**. Confirm the duration and attendance, write a short shared summary, and save. You can explicitly choose **Scheduled** or **Cancelled** when appropriate; future lessons remain scheduled. Completed lessons leave **To finish** once they have a topic and shared summary. Expand a student’s **Attendance & progress** section when you want to record progress, practice needs, or next steps. It is folded by default. Rates are set in the family editor, not in the lesson form.

Use the private class or student notes for information that should remain in the app. They are excluded from report generation, PDFs, and copied email text.

Absent or excused attendance turns billing off for that student by default. You can choose **Billable** if your arrangement requires payment for that absence. A cancelled class is not invoiced. To record a make-up, select the earlier missed or cancelled class and review its billing: leave the replacement unbilled if it was already paid for. Linking a make-up does not automatically issue a credit or change an earlier invoice.

Existing lessons keep their recorded rates when a family's default rate changes. A lesson that appears on an active invoice has its financial details locked. Its teaching notes remain editable.

## Monthly parent reports

Select **Report + invoice** to prepare both together, or **Parent report** for a report alone. Choose a student and confirm the dates. The previous calendar month is selected by default. For a single-class report, set both dates to that class's date.

The report includes attended, completed classes in the selected period. A personal message can introduce the month, explain your approach, or address the parents directly. It appears above the lesson content. This message and all generated report sections can be edited in the preview before sending.

The combined PDF puts the student report first and the family invoice on a new page. It reuses a matching saved report or invoice, preserving reviewed text and recorded payments, rather than charging lessons twice. The combined preview includes both documents; exporting and marking it sent updates both records. An invoice covering only part of the requested period must be handled separately or combined using its matching date range.

Save edits before exporting. Empty progress or next-step sections are omitted from the PDF. Long content continues across pages with page numbering and embedded fonts. The preview displays the same text and styling in a continuous view; the exported PDF is paginated for Letter paper.

The report is a saved copy: editing lesson notes later does not change it. Open an unsent report to edit that copy. An identical student/date range cannot be generated twice while its earlier report is active. Void an obsolete report if you need to regenerate it from current lesson notes. **Void report** takes effect immediately, with no reason or confirmation.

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

The app checks the public GitHub release feed every time it starts. An available update shows a notification and progress, then downloads, verifies its checksum, creates a safety backup, installs, and reopens automatically before you start editing. An offline or failed check lets you continue using the app. Checks every six hours and **Check for updates** in Settings offer **Update & restart** instead of interrupting your work. Save or close any editor before using that button. A failed download does not close the app or install anything. Versions before 1.1.1 need one manual installer upgrade to gain this feature. Installation and uninstallation do not remove your data. Do not copy an open working database manually; use **Save backup** to create a consistent copy.

Archived students remain in reports, invoices, and historical lessons. Stop their active schedules before archiving them. Students with lesson history cannot be moved between families; create a new student record for a new billing relationship.

## Deleting records

Use **Delete** beside a lesson, document, student, or weekly class. Families can be deleted from their editor. A confirmation is required, and there is no trash or undo list. Voided documents can be deleted after enabling **Show voided documents**. Paid invoices can also be deleted; their recorded payments are removed with them. Invoice numbers are never reused.

Deleting a lesson preserves already-generated report and invoice copies. A deleted recurring occurrence will not be generated again. Deleting a weekly class removes its future scheduled sessions and stops recurrence; completed and past sessions remain independent lessons.

Deleting a student removes their participation in lessons and schedules. Shared classes retain other students; empty classes are removed. Deleting a family also deletes its students and their lesson participation. Saved documents remain until you delete them separately. Deleting an invoice releases its lesson charges for billing again and removes it from any linked report PDF.

Right-click any saved lesson, document, student, family, or weekly class for its actions. **Delete** is available even for voided documents and inside an editor. Documents also offer export, copied email, sent status, and report voiding. Text fields keep their usual editing commands.
