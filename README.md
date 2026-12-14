# Email to Answer workspace

The React workspace uses the local email, processing, answer, history, and evidence APIs. The workspace launcher starts Vite and the backend on loopback and generates a fresh internal credential on each run. Start the document worker separately when processing uploads.

## What to install

- **Node.js 24 with npm.** Select version 24 in the Windows installer download. Confirm both commands work in a new PowerShell window with `node --version` and `npm.cmd --version`. [Node.js downloads](https://nodejs.org/en/download)
- **A web browser** such as Edge, Chrome, or Firefox to open the workspace.
- **Project dependencies.** Keep `client` and `server` side by side. Run `npm.cmd ci` once in each directory. The client command installs React, Vite, TypeScript, and the other frontend packages from its lockfile.

The launcher starts the backend from the sibling `server` directory, so complete the backend installation and configuration before launching the UI. [Server installation checklist](../server/README.md#what-to-install)

## Configuration

| Setting | Existing workspace | Isolated E2E workspace |
| --- | --- | --- |
| `EMAIL_WORKSPACE_PROFILE` in the launching PowerShell session | `existing` | `e2e` |
| Development address | `http://127.0.0.1:5173` by default when available | `http://127.0.0.1:5174` by default |
| Backend | Launcher starts the sibling `server` on a free loopback port | Same launcher with isolated database and storage |

The browser calls same-origin `/api/emails` routes. The launcher supplies the backend bearer token through its proxy. This setup requires no `client/.env` settings. Keep database credentials, AWS credentials, and API tokens out of Vite variables and browser code.

Set `EMAIL_WORKSPACE_PROFILE` before running the launcher and use the same profile in the worker terminal. `--port` selects the frontend port, `--strictPort` fails if it is occupied, and `--open` launches the browser. E2E mode always uses strict port selection. [E2E provisioning and startup](../server/docs/e2e-workspace.md)

To preview the built frontend, run these commands from `client` after configuring the same backend services.

```powershell
npm.cmd run build
npm.cmd run preview -- --port 4173 --strictPort --open
```

## Start locally from PowerShell

From `client`, run the following for the existing profile. Stop any frontend occupying port 5173 with Ctrl+C. You can leave a worker running if it uses the same profile.

```powershell
$env:EMAIL_WORKSPACE_PROFILE = 'existing'
npm.cmd run dev -- --port 5173 --strictPort
```

If the pg-boss worker is stopped, start it in a second terminal. Enable S3 uploads only when you are authorized to use the configured private bucket. Keep optional visual extraction and recovery disabled for the first smoke test.

```powershell
Set-Location 'C:\Users\kpada\OneDrive\Documents\email-to-answer\server'
$env:EMAIL_WORKSPACE_PROFILE = 'existing'
$env:ALLOW_S3_UPLOAD = 'true'
$env:PIPELINE_VISUAL_EXTRACTION = 'false'
$env:PIPELINE_PAGE_RECOVERY = 'false'
npm.cmd run worker
```

Open the address printed by Vite. To go directly to the existing assessment email, run this in PowerShell.

```powershell
$assessmentId = '37af6317-77bb-43f2-a6ce-74a52fb4bad5'
Start-Process "http://127.0.0.1:5173/?email=$assessmentId"
```

The workspace is intended for a trusted local machine. The browser-facing proxy accepts same-origin requests from the local workspace. Direct calls to a standalone backend still use its bearer token.

To upload a previously processed EML from scratch, use the [isolated E2E workspace](../server/docs/e2e-workspace.md).

## Check the existing assessment email

If the email is still marked **Stored**, check the committed artifacts using the read-only diagnostic.

```powershell
Set-Location 'C:\Users\kpada\OneDrive\Documents\email-to-answer\server'
$assessmentId = '37af6317-77bb-43f2-a6ce-74a52fb4bad5'
npx.cmd ts-node src/scripts/test-answer-readiness.ts $assessmentId
```

If the diagnostic reports `"status": "READY"` while the workspace still says **Stored**, the guarded flag records the status transition from existing artifacts. Refresh **Processing status** afterwards.

```powershell
npx.cmd ts-node src/scripts/test-answer-readiness.ts $assessmentId --mark-ready
```

1. Expand **Email details and attachments**. Verify the sender, recipients, message text, and any PDF page count.
2. Once **Ready for questions** appears, enter `What was the total managed expenditure?` and select **Ask**. Select a citation on a financial claim. Check the filename, cited physical page, excerpt, and raw value where present. Use **Open PDF** if your browser does not navigate to the page inside the panel.
3. Ask `What is the latest submission deadline and has approval been granted?`. Select a citation on an email claim and verify that the panel says **Email Thread** and shows the attributed segment.
4. Select **History**, reopen an earlier answer, and check that its status, warnings, and citations still appear. Switch emails to check that their histories stay separate.

## Upload and monitor the synthetic fixture

```powershell
Set-Location 'C:\Users\kpada\OneDrive\Documents\email-to-answer\server'
$fixture = (Resolve-Path 'tests\fixtures\synthetic\renewal-ticket.eml').Path
& explorer.exe "/select,$fixture"
```

Open **Upload email** in the browser, drag in the selected file or choose it from the file picker, and submit. The client opens the ID returned by the backend. Re-uploading the same fixture should reopen that email and its existing job. Watch **Processing status** and the committed counts until the job is ready or reports an error. With S3 storage disabled, processing can pause after the scan.

The **Processing status** card polls automatically. For a PowerShell status check against a separately started API on port 3000, copy the email ID from the browser address and use that API's token.

```powershell
$emailId = Read-Host 'Email ID'
$storageEnabled = $true  # Set to $false if the worker started without S3 uploads.
$protectedToken = Read-Host 'Local backend token' -AsSecureString
$headers = @{ Authorization = 'Bearer ' + [Net.NetworkCredential]::new('', $protectedToken).Password }
try {
  do {
    $status = (Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/emails/$emailId/status" -Headers $headers).data
    $status | Select-Object status, currentStage, extractedPages, totalPages, normalizedBatches, generatedChunks, indexedChunks, validationStatus, reviewIssueCount, retrievalEligible, error
    if ($status.status -in 'READY','FAILED','SCAN_FAILED','INFECTED' -or
        (!$storageEnabled -and $status.status -eq 'SCANNED_CLEAN')) { break }
    Start-Sleep -Seconds 5
  } while ($true)
} finally {
  Remove-Variable headers, protectedToken -ErrorAction SilentlyContinue
}
```

## Offline verification

```powershell
npx.cmd tsc -b
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

The frontend tests mock the protected API. Live worker processing, model responses, and the browser PDF viewer require the manual checks above. PDF navigation uses the browser's viewer and displays the cited physical page and excerpt. Bounding-box overlays would require a viewer that exposes the PDF coordinate transform.

## Optional PowerShell API checks

The UI checks above exercise the client. These commands require a separately started API on port 3000 with a bearer token. See the [standalone API startup instructions](../server/docs/automated-pipeline.md#start-or-restart-locally).

```powershell
Set-Location 'C:\Users\kpada\OneDrive\Documents\email-to-answer\server'
$api = 'http://127.0.0.1:3000/api/emails'
$assessment = "$api/37af6317-77bb-43f2-a6ce-74a52fb4bad5"
$secureToken = Read-Host 'Local backend token' -AsSecureString
$headers = @{ Authorization = 'Bearer ' + [Net.NetworkCredential]::new('', $secureToken).Password }
try {
  $body = @{ question = 'What was the total managed expenditure?' } | ConvertTo-Json -Compress
  $financial = Invoke-RestMethod "$assessment/ask" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
  $financial
  $pdfCitation = $financial.citations | Where-Object { !$_.emailSegmentId -and $_.physicalPages } | Select-Object -First 1
  if ($pdfCitation) {
    $citedPdf = Join-Path ([IO.Path]::GetTempPath()) ('cited-' + [Guid]::NewGuid().ToString('N') + '.pdf')
    Invoke-WebRequest "$assessment/attachments/$($pdfCitation.attachmentId)/pdf" -Headers $headers -OutFile $citedPdf -UseBasicParsing
    $pdfCitation | Select-Object filename, physicalPages, excerpt
    Start-Process $citedPdf
  }
  $body = @{ question = 'What is the latest submission deadline and has approval been granted?' } | ConvertTo-Json -Compress
  $message = Invoke-RestMethod "$assessment/ask" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
  $message
  $emailCitation = $message.citations | Where-Object emailSegmentId | Select-Object -First 1
  if ($emailCitation) {
    (Invoke-RestMethod "$assessment/thread-segments/$($emailCitation.emailSegmentId)" -Headers $headers).data
  }
  $fixture = (Resolve-Path 'tests\fixtures\synthetic\renewal-ticket.eml').Path
  $curlHeader = 'header = "' + 'Authorization: ' + $headers.Authorization + '"'
  $receipt = $curlHeader | curl.exe --config - --fail --silent --show-error -F "file=@$fixture" "$api/upload" | ConvertFrom-Json
  $receipt.data
  if ($receipt.data.emailId) {
    (Invoke-RestMethod "$api/$($receipt.data.emailId)/status" -Headers $headers).data
  }
} finally {
  Remove-Variable headers, secureToken, curlHeader -ErrorAction SilentlyContinue
}
```

The PDF check writes a local copy in your temporary folder and prints the cited physical page. The workspace also passes that page number to its embedded viewer.
