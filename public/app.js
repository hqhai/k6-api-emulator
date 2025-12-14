const templates = {
  basic: `import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '3s',
};

export default function () {
  const res = http.get('https://httpbin.org/get');
  
  // LOGGING FOR FRONTEND PREVIEW
  if (__ITER === 0 && __VU === 1) {
    console.log('FIRST_RESPONSE_START');
    try { console.log(JSON.stringify(res.body)); } catch(e) { console.log(res.body); }
    console.log('FIRST_RESPONSE_END');
  }

  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  
  console.log('Request executed');
  sleep(1);
}`,
  load: `import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '5s', target: 5 },  // Ramp up to 5 users
    { duration: '10s', target: 5 }, // Stay at 5 users
    { duration: '5s', target: 0 },  // Ramp down
  ],
};

export default function () {
  const res = http.get('https://test.k6.io');

  // LOGGING FOR FRONTEND PREVIEW
  if (__ITER === 0 && __VU === 1) {
    console.log('FIRST_RESPONSE_START');
    try { console.log(JSON.stringify(res.body)); } catch(e) { console.log(res.body); }
    console.log('FIRST_RESPONSE_END');
  }

  check(res, { 'status was 200': (r) => r.status == 200 });
  sleep(1);
}`,
  parallel: `import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 2,
  duration: '5s',
};

export default function () {
  // Batch processing (Parallel)
  const responses = http.batch([
    ['GET', 'https://httpbin.org/get'],
    ['GET', 'https://httpbin.org/uuid'],
    ['GET', 'https://httpbin.org/user-agent'],
  ]);

  // Capture first request of batch
  if (__ITER === 0 && __VU === 1) {
    console.log('FIRST_RESPONSE_START');
    console.log(responses[0].body);
    console.log('FIRST_RESPONSE_END');
  }

  check(responses[0], { 'status is 200': (r) => r.status === 200 });
  
  console.log('Batch batch executed');
}`
};

// Initial load
document.getElementById('codeEditor').value = templates.basic;

function loadTemplate(name) {
  if (confirm('Discard current changes and load template?')) {
    document.getElementById('codeEditor').value = templates[name];
  }
}

document.getElementById('runBtn').addEventListener('click', async () => {
  const scriptContent = document.getElementById('codeEditor').value;

  if (!scriptContent.trim()) {
    alert('Script cannot be empty');
    return;
  }

  const runBtn = document.getElementById('runBtn');
  const loader = runBtn.querySelector('.loader');
  const btnText = runBtn.querySelector('.btn-text');
  const consoleOutput = document.getElementById('consoleOutput');

  // UI Loading State
  runBtn.disabled = true;
  loader.classList.remove('hidden');
  btnText.textContent = 'Running k6...';
  consoleOutput.textContent = 'Initializing execution...';

  // Reset stats
  document.getElementById('totalRequests').textContent = '-';
  document.getElementById('avgResponseTime').textContent = '-';
  document.getElementById('failureRate').textContent = '-';

  try {
    const response = await fetch('/api/run-emulator', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ scriptContent })
    });

    const data = await response.json();

    if (response.ok) {
      updateDashboard(data);
    } else {
      consoleOutput.textContent = 'Error: ' + (data.error || 'Unknown error');
      if (data.details) consoleOutput.textContent += '\n\n' + data.details;
    }

  } catch (error) {
    consoleOutput.textContent = 'Fetch error: ' + error.message;
  } finally {
    runBtn.disabled = false;
    loader.classList.add('hidden');
    btnText.textContent = 'Run Script';
  }
});

function updateDashboard(data) {
  const summary = data.summary || {};
  const stdout = data.stdout || '';

  const startMarker = 'FIRST_RESPONSE_START';
  const endMarker = 'FIRST_RESPONSE_END';

  // 1. Try to get response from Backend (Pre-parsed)
  let firstResponse = data.firstResponse;

  // 2. Fallback: Parse from stdout if Backend didn't catch it
  if (!firstResponse) {
    firstResponse = "No response captured. \nTip: In your script, use console.log('FIRST_RESPONSE_START', res.body, 'FIRST_RESPONSE_END') to see it here.";

    // Check if stdout contains our markers

    const startIndex = stdout.indexOf(startMarker);
    const endIndex = stdout.indexOf(endMarker);

    if (startIndex !== -1 && endIndex !== -1) {
      firstResponse = stdout.substring(startIndex + startMarker.length, endIndex).trim();
      // Clean up any extra quotes if it was JSON stringified
      if (firstResponse.startsWith('"') && firstResponse.endsWith('"')) {
        try {
          firstResponse = JSON.parse(firstResponse);
        } catch (e) { }
      }
    }
  }

  // Update UI
  // Remove the data block from stdout display to keep it clean
  const cleanStdout = stdout.replace(new RegExp(startMarker + '[\\s\\S]*?' + endMarker), '[...Response Body extracted below...]');
  document.getElementById('consoleOutput').textContent = cleanStdout + '\n\n--- EXECUTION FINISHED ---';

  // Display Response Body
  // Display Response Body
  let displayBody = firstResponse;

  // Recursively try to parse JSON strings until it's an object or fails
  // This handles cases like "{\"foo\":\"bar\"}" -> object
  if (typeof displayBody === 'string') {
    try {
      // Attempt parse up to 5 times (unwrap nested stringify)
      for (let i = 0; i < 5; i++) {
        // Only try parsing if it looks vaguely like data (object, array, or quoted string)
        // But checking startsWith can be tricky if it's "{\"..."
        // So we simply try parsing.
        const temp = JSON.parse(displayBody);

        // If the result is an object, we found it!
        if (typeof temp === 'object' && temp !== null) {
          displayBody = temp;
          break;
        }
        // If it's still a string (unwrapped one level), update and continue loop
        displayBody = temp;
      }
    } catch (e) {
      // Stop parsing if invalid JSON
    }
  }

  document.getElementById('responseBody').textContent = typeof displayBody === 'object' ? JSON.stringify(displayBody, null, 2) : displayBody;

  // Visual enhancement: Apply syntax highlighting syntax if possible (future)
  // For now just ensuring it's not a block of text

  // Update Metrics
  const metrics = summary.metrics || {};

  const totalReqs = metrics.http_reqs ? metrics.http_reqs.count : 0;
  const avgTime = metrics.http_req_duration ? metrics.http_req_duration.avg.toFixed(2) + 'ms' : '0ms';
  const failedReqs = metrics.http_req_failed ? (metrics.http_req_failed.rate * 100).toFixed(2) + '%' : '0%';

  document.getElementById('totalRequests').textContent = totalReqs;
  document.getElementById('avgResponseTime').textContent = avgTime;
  document.getElementById('failureRate').textContent = failedReqs;
}

// Modal Functions
function openImportModal() {
  const modal = document.getElementById('importModal');
  modal.classList.remove('hidden');
  // Small delay to allow display change to render before opacity transition
  setTimeout(() => {
    modal.classList.add('visible');
  }, 10);
}

function closeImportModal() {
  const modal = document.getElementById('importModal');
  modal.classList.remove('visible');

  // Wait for opacity transition (0.3s) before hiding
  setTimeout(() => {
    modal.classList.add('hidden');
  }, 300);
}

// Close on outside click
document.getElementById('importModal').addEventListener('click', (e) => {
  if (e.target.id === 'importModal') closeImportModal();
});

function convertAndLoadCurl() {
  const curlStr = document.getElementById('curlInput').value;
  const vus = document.getElementById('importVus').value || 1;
  const duration = document.getElementById('importDuration').value || '30s';

  if (!curlStr.trim()) {
    alert('Please paste a cURL command');
    return;
  }

  try {
    const k6Script = parseCurlToK6(curlStr, vus, duration);
    document.getElementById('codeEditor').value = k6Script;
    closeImportModal();
  } catch (e) {
    alert('Failed to parse cURL: ' + e.message);
  }
}

function parseCurlToK6(curlStr, vus, duration) {
  // 1. Basic Cleaning
  const cleanStr = curlStr.replace(/[\r\n\\]+/g, ' ').replace(/\s+/g, ' ').trim();

  // 2. Extract URL
  const urlMatch = cleanStr.match(/(https?:\/\/[^\s"']+)/);
  if (!urlMatch) throw new Error("Could not find URL");
  const url = urlMatch[0];

  // 3. Extract Method
  const methodMatch = cleanStr.match(/-X\s+([A-Z]+)/i);
  let method = methodMatch ? methodMatch[1].toUpperCase() : 'GET';

  // 4. Extract Header
  const headers = {};
  const headerRegex = /-H\s+["']([^"']+)["']/g;
  let match;
  while ((match = headerRegex.exec(cleanStr)) !== null) {
    const parts = match[1].split(':');
    if (parts.length >= 2) {
      const key = parts[0].trim();
      const value = parts.slice(1).join(':').trim();
      headers[key] = value;
    }
  }

  // 5. Extract Body
  // Check for -d, --data, --data-raw
  let body = 'null';
  const bodyMatch = cleanStr.match(/(-d|--data|--data-raw)\s+["'](.+?)["']/); // Non-greedy capture
  if (bodyMatch) {
    if (method === 'GET') method = 'POST'; // Switch to POST if data present
    try {
      // If valid JSON, keep it formatted
      const jsonObj = JSON.parse(bodyMatch[2]);
      body = JSON.stringify(JSON.stringify(jsonObj)); // Double stringify for embedding in template
    } catch (e) {
      // Raw string
      body = JSON.stringify(bodyMatch[2]);
    }
  }

  // Handle Duration vs Iterations
  let optionsBlock = '';
  // If it's a pure number (1, 10, 100) -> Treat as iterations
  if (/^\d+$/.test(duration.trim())) {
    optionsBlock = `vus: ${vus},
  iterations: ${duration},`;
  } else {
    // Otherwise treat as duration string (10s, 1m)
    optionsBlock = `vus: ${vus},
  duration: '${duration}',`;
  }

  // 6. Generate Script
  return `import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  ${optionsBlock}
};

export default function () {
  const url = '${url}';
  
  const params = {
    headers: ${JSON.stringify(headers, null, 4)},
  };
  
  let res;
  
  // Execution
  ${method === 'GET' ? `res = http.get(url, params);` :
      method === 'POST' ? `res = http.post(url, ${body}, params);` :
        method === 'PUT' ? `res = http.put(url, ${body}, params);` :
          method === 'DELETE' ? `res = http.del(url, ${body}, params);` :
            `res = http.request('${method}', url, ${body}, params);`}

  // Log response for Frontend Preview
  // Log response for Frontend Preview
  if (__ITER === 0 && __VU === 1) {
    console.log('FIRST_RESPONSE_START');
    try {
        console.log(JSON.stringify(res.body)); 
    } catch(e) {
        console.log(res.body);
    }
    console.log('FIRST_RESPONSE_END');
  }

  check(res, {
    'status is 200': (r) => r.status === 200,
  });
}`;
}
