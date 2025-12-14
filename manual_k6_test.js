import http from 'k6/http';
import { check, sleep } from 'k6';

// 1. Cấu hình bài test (Simulation Config)
export const options = {
    // Giai đoạn test (Stages)
    stages: [
        { duration: '30s', target: 20 }, // Tăng lên 20 người dùng trong 30s
        { duration: '1m', target: 20 },  // Duy trì 20 người dùng trong 1 phút
        { duration: '10s', target: 0 },  // Giảm về 0 trong 10s
    ],
    // Hoặc cấu hình đơn giản:
    // vus: 10,
    // duration: '30s',
};

// 2. Logic của từng Virtual User
export default function () {
    const url = 'https://httpbin.org/post';

    const payload = JSON.stringify({
        email: 'test@example.com',
        password: 'password123',
    });

    const params = {
        headers: {
            'Content-Type': 'application/json',
        },
    };

    // Gửi request
    const res = http.post(url, payload, params);

    // Kiểm tra kết quả (Assertions)
    check(res, {
        'status is 200': (r) => r.status === 200,
        'response time < 500ms': (r) => r.timings.duration < 500,
    });

    // Nghỉ 1s giữa các lần gọi
    sleep(1);
}
