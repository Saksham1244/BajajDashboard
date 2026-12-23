const sql = require('mssql/msnodesqlv8');
require('dotenv').config();

const serverName = process.env.DB_SERVER || 'localhost';
const databaseName = process.env.DB_NAME || 'PPMS_BajajPant';

const isSqlAuth = Boolean(
    process.env.DB_USER && process.env.DB_PASSWORD
);

const driver = 'ODBC Driver 18 for SQL Server';

const connString = isSqlAuth
    ? `Driver={${driver}};Server=${serverName},${process.env.DB_PORT || 1433};Database=${databaseName};Uid=${process.env.DB_USER};Pwd=${process.env.DB_PASSWORD};Encrypt=No;TrustServerCertificate=Yes;`
    : `Driver={${driver}};Server=${serverName},${process.env.DB_PORT || 1433};Database=${databaseName};Trusted_Connection=Yes;Encrypt=No;TrustServerCertificate=Yes;`;

const config = {
    connectionString: connString,
    driver: 'msnodesqlv8'
};

const poolPromise = new sql.ConnectionPool(config)
    .connect()
    .then(pool => {
        console.log(
            `[MSSQL] CONNECTED SUCCESSFULLY to ${databaseName} on ${serverName}`
        );
        return pool;
    })
    .catch(err => {
        console.error('[MSSQL] Database connection failed:', err.message);
        return null;
    });

module.exports = {
    sql,
    poolPromise
};
