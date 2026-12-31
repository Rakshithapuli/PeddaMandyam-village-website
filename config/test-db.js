
const mysql = require('mysql2');

const db = mysql.createPool({
    host: '127.0.0.1',
    user: 'root',
    password: 'Projects@2026#safe',
    database: 'peddamandyam_panchayat',
    port: 3306,
    ssl: false,
    allowPublicKeyRetrieval: true,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

db.getConnection((err, connection) => {
    if (err) {
        console.error('MySQL connection failed:', err.message);
        return;
    }

    console.log('Panchayat database connected successfully!');
    connection.release();
});

module.exports = db;
