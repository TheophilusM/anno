# Planning and recovery checks

Run `npm run test:workflows` before the device checks. The suite uses sample plans and replaces network calls and notification delivery. It does not send invitations or change Google data.

For the live checks, use a test planner on a computer and a phone. Use a separate test account for the recipient. Sharing grants access to the whole Anno shared calendar, including plans from earlier years. Check its contents before inviting the recipient.

1. Open the same saved trip on both devices. Record a 100 expense on the phone and edit the trip note on the computer before refreshing. Reopen both copies. The new note and one expense should remain. Repeat with two different titles. Choose one when prompted and check it on both devices.
2. Publish a test plan to Calendar. If the event appears before Drive finishes saving, disconnect that device, retry from the other device, then reconnect the first. Check for one event and a saved year. If both writes finished before the interruption, record the check as inconclusive. The automated test forces the failure between those writes.
3. Tick two tasks, set aside 80, record a 30 expense from savings and delete the unpublished test plan. Undo five times. Check the plan, original balances and tasks after reloading. Undo should disappear when the history is empty.
4. Export a USD plan with a 4,200 budget as JSON. Import into an empty ZAR test planner for the same year. Cancel first and check nothing was added. Retry with an explicit rand amount and check it after reloading. Remove the currency from the test JSON and check that confirmation is still required.
5. Share a plan with money and notes hidden. Invite the test recipient as a reader. Check both Calendar and Anno from the recipient account, copy the plan, then revoke access from the owner account. Refresh the recipient. The shared entry should disappear and the personal copy should remain without the hidden details.
6. Enable notifications in the installed app on the phone. Set a timed appointment 20 minutes ahead with a 15-minute reminder. Keep Anno open through the reminder time and check for one alert. Reopen it and check for duplicates. For a separate appointment published to Calendar, close Anno and check phone delivery through Google Calendar.

Record the deployed version, device, browser, time zone and result for each run. Keep plan details and account addresses out of the report.
