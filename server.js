const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

app.post('/api/run-emulator', (req, res) => {
    try {
        const { scriptContent } = req.body;

        if (!scriptContent) {
            return res.status(400).json({ error: 'Script content is required' });
        }

        const timestamp = Date.now();
        const scriptPath = path.join(__dirname, `script_${timestamp}.js`);
        const summaryPath = path.join(__dirname, `summary_${timestamp}.json`);

        // Write the raw script from the user to a file
        fs.writeFileSync(scriptPath, scriptContent);

        console.log(`Executing user script: ${scriptPath}`);

        const k6Process = spawn('k6', ['run', scriptPath, '--summary-export', summaryPath]);

        let stdoutCaptured = '';
        let stderrCaptured = '';

        // We will try to capture custom logs if the user puts them in the script
        // But primarily we return the summary and stdout

        k6Process.stdout.on('data', (data) => {
            stdoutCaptured += data.toString();
        });

        k6Process.stderr.on('data', (data) => {
            stderrCaptured += data.toString();
        });

        k6Process.on('close', (code) => {
            let summary = {};
            try {
                if (fs.existsSync(summaryPath)) {
                    summary = JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
                }
            } catch (e) {
                console.error("Summary read error", e);
            }

            // Cleanup
            try {
                if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath);
                if (fs.existsSync(summaryPath)) fs.unlinkSync(summaryPath);
            } catch (cleanupErr) { }

            // Extract First Response Body from stdout if present
            // Extract First Response Body from STDERR (k6 logs here)
            let firstResponse = null;
            const startMarker = 'FIRST_RESPONSE_START';
            const endMarker = 'FIRST_RESPONSE_END';

            // Search in stderr
            const targetLog = stderrCaptured;
            const startIndex = targetLog.indexOf(startMarker);
            const endIndex = targetLog.indexOf(endMarker);

            if (startIndex !== -1 && endIndex !== -1) {
                // Get the content line(s) between markers
                let rawBody = targetLog.substring(startIndex + startMarker.length, endIndex).trim();

                // k6 format: INFO[0000] <CONTENT> source=console
                // We need to clean this up.
                // Regex to strip prefix (INFO[...]) and suffix (source=console)
                // Note: The content itself might be on multiple lines or just one line

                // Simplest approach: Try to find the first '{' and last '}'
                const jsonStart = rawBody.indexOf('{');
                const jsonEnd = rawBody.lastIndexOf('}');

                if (jsonStart !== -1 && jsonEnd !== -1) {
                    const jsonStr = rawBody.substring(jsonStart, jsonEnd + 1);
                    try {
                        firstResponse = JSON.parse(jsonStr);
                    } catch (e) {
                        firstResponse = jsonStr; // Fallback to string
                    }
                } else {
                    // Fallback: simple cleanup if not JSON
                    firstResponse = rawBody
                        .replace(/^INFO\[\d+\]\s*/, '') // Remove prefix
                        .replace(/\s*source=console$/, '') // Remove suffix
                        .trim();
                }
            }

            if (code !== 0) {
                return res.status(500).json({ error: 'k6 execution failed', details: stderrCaptured, stdout: stdoutCaptured, firstResponse });
            }

            res.json({
                summary: summary,
                stdout: stdoutCaptured,
                firstResponse: firstResponse
            });
        });

    } catch (err) {
        res.status(500).json({ error: 'Internal server error: ' + err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
