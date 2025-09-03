import express from "express";
import cors from "cors";
import sqlite3 from "sqlite3";
import path from "path";
import bodyParser from "body-parser";
const app = express();
const PORT = process.env.PORT || 5000;
// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.json());
// Database setup
const db = new sqlite3.Database("./database.db");
// Create tables
db.serialize(() => {
    // Tabel pentru stocul curent
    db.run(`
    CREATE TABLE IF NOT EXISTS fuel_stock (
      id INTEGER PRIMARY KEY,
      large_tank REAL DEFAULT 0,
      small_tank REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
    // Tabel pentru istoric
    db.run(`
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      large_tank REAL NOT NULL,
      small_tank REAL NOT NULL,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      operator TEXT,
      tractor TEXT,
      work_type TEXT,
      details TEXT,
      amount REAL
    )
  `);
    // Tabel pentru tractoare
    db.run(`
    CREATE TABLE IF NOT EXISTS tractors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    )
  `);
    // Tabel pentru operatori
    db.run(`
    CREATE TABLE IF NOT EXISTS operators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    )
  `);
    // Inițializează stocul dacă nu există
    db.get("SELECT * FROM fuel_stock WHERE id = 1", (err, row) => {
        if (!row) {
            db.run("INSERT INTO fuel_stock (id, large_tank, small_tank) VALUES (1, 0, 0)");
        }
    });
    // Adaugă tractoare default
    const tractors = [
        "Fendt 1050 Vario",
        "Fendt 1050 Vario",
        "Case IH 360",
        " Claas Axion 950",
        " Case Puma 160",
    ];
    tractors.forEach((tractor) => {
        db.run("INSERT OR IGNORE INTO tractors (name) VALUES (?)", [tractor]);
    });
    // Adaugă operatori default
    const operators = [
        "Bunduc Constantin",
        "Ciobanu Victor",
        "Lazar Stefan",
        "Pletea Ion",
    ];
    operators.forEach((operator) => {
        db.run("INSERT OR IGNORE INTO operators (name) VALUES (?)", [operator]);
    });
});
// API Routes
// Get current stock
app.get("/api/stock", (req, res) => {
    db.get("SELECT * FROM fuel_stock WHERE id = 1", (err, row) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(row || { large_tank: 0, small_tank: 0 });
    });
});
// Update stock
app.post("/api/stock", (req, res) => {
    const { large_tank, small_tank } = req.body;
    db.run("UPDATE fuel_stock SET large_tank = ?, small_tank = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1", [large_tank, small_tank], function (err) {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json({ large_tank, small_tank });
    });
});
// Get history
app.get("/api/history", (req, res) => {
    db.all("SELECT * FROM history ORDER BY id DESC LIMIT 50", (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(rows || []);
    });
});
// Add history entry
app.post("/api/history", (req, res) => {
    const { action, date, time, large_tank, small_tank, operator, tractor, work_type, details, amount, } = req.body;
    db.run(`INSERT INTO history (action, date, time, large_tank, small_tank, operator, tractor, work_type, details, amount) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        action,
        date,
        time,
        large_tank,
        small_tank,
        operator,
        tractor,
        work_type,
        details,
        amount,
    ], function (err) {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json({ id: this.lastID });
    });
});
// Delete history entry
app.delete("/api/history/:id", (req, res) => {
    const { id } = req.params;
    db.run("DELETE FROM history WHERE id = ?", [id], function (err) {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json({ deleted: this.changes });
    });
});
// Get tractors
app.get("/api/tractors", (req, res) => {
    db.all("SELECT * FROM tractors", (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(rows || []);
    });
});
// Get operators
app.get("/api/operators", (req, res) => {
    db.all("SELECT * FROM operators", (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(rows || []);
    });
});
// Add fuel from cistern
app.post("/api/cistern", (req, res) => {
    const { tank, amount } = req.body;
    db.get("SELECT * FROM fuel_stock WHERE id = 1", (err, row) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        const newLarge = tank === "large" ? row.large_tank + amount : row.large_tank;
        const newSmall = tank === "small" ? row.small_tank + amount : row.small_tank;
        // Check capacity
        if (newLarge > 20000) {
            res.status(400).json({ error: "Depășește capacitatea bazinului mare!" });
            return;
        }
        if (newSmall > 9000) {
            res.status(400).json({ error: "Depășește capacitatea bazinului mic!" });
            return;
        }
        // Update stock
        db.run("UPDATE fuel_stock SET large_tank = ?, small_tank = ? WHERE id = 1", [newLarge, newSmall], (err) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            // Add to history
            const action = tank === "large"
                ? `Alimentare Bazin Mare: +${amount} L (din cisternă)`
                : `Alimentare Bazin Mic: +${amount} L (din cisternă)`;
            const now = new Date();
            db.run("INSERT INTO history (action, date, time, large_tank, small_tank, amount) VALUES (?, ?, ?, ?, ?, ?)", [
                action,
                now.toLocaleDateString("ro-RO"),
                now.toLocaleTimeString("ro-RO"),
                newLarge,
                newSmall,
                amount,
            ], (err) => {
                if (err)
                    console.error(err);
            });
            res.json({ large_tank: newLarge, small_tank: newSmall });
        });
    });
});
// Transfer between tanks
app.post("/api/transfer", (req, res) => {
    const { direction, amount } = req.body;
    db.get("SELECT * FROM fuel_stock WHERE id = 1", (err, row) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        let newLarge = row.large_tank;
        let newSmall = row.small_tank;
        if (direction === "largeToSmall") {
            if (amount > row.large_tank) {
                res
                    .status(400)
                    .json({ error: "Cantitate insuficientă în bazinul mare!" });
                return;
            }
            if (row.small_tank + amount > 9000) {
                res.status(400).json({ error: "Depășește capacitatea bazinului mic!" });
                return;
            }
            newLarge -= amount;
            newSmall += amount;
        }
        else {
            if (amount > row.small_tank) {
                res
                    .status(400)
                    .json({ error: "Cantitate insuficientă în bazinul mic!" });
                return;
            }
            if (row.large_tank + amount > 20000) {
                res
                    .status(400)
                    .json({ error: "Depășește capacitatea bazinului mare!" });
                return;
            }
            newSmall -= amount;
            newLarge += amount;
        }
        // Update stock
        db.run("UPDATE fuel_stock SET large_tank = ?, small_tank = ? WHERE id = 1", [newLarge, newSmall], (err) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            // Add to history
            const action = direction === "largeToSmall"
                ? `Transfer Mare → Mic: ${amount} L`
                : `Transfer Mic → Mare: ${amount} L`;
            const now = new Date();
            db.run("INSERT INTO history (action, date, time, large_tank, small_tank, amount) VALUES (?, ?, ?, ?, ?, ?)", [
                action,
                now.toLocaleDateString("ro-RO"),
                now.toLocaleTimeString("ro-RO"),
                newLarge,
                newSmall,
                amount,
            ], (err) => {
                if (err)
                    console.error(err);
            });
            res.json({ large_tank: newLarge, small_tank: newSmall });
        });
    });
});
// Consumption
app.post("/api/consumption", (req, res) => {
    const { tractor, operator, workType, details, amount } = req.body;
    db.get("SELECT * FROM fuel_stock WHERE id = 1", (err, row) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        if (amount > row.small_tank) {
            res.status(400).json({ error: "Cantitate insuficientă în bazinul mic!" });
            return;
        }
        const newSmall = row.small_tank - amount;
        // Update stock
        db.run("UPDATE fuel_stock SET small_tank = ? WHERE id = 1", [newSmall], (err) => {
            if (err) {
                res.status(500).json({ error: err.message });
                return;
            }
            // Add to history
            let action = `Consum ${tractor}: -${amount} L | Operator: ${operator} | Lucrare: ${workType}`;
            if (details) {
                action += ` | ${details}`;
            }
            const now = new Date();
            db.run(`INSERT INTO history (action, date, time, large_tank, small_tank, operator, tractor, work_type, details, amount) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                action,
                now.toLocaleDateString("ro-RO"),
                now.toLocaleTimeString("ro-RO"),
                row.large_tank,
                newSmall,
                operator,
                tractor,
                workType,
                details,
                -amount,
            ], (err) => {
                if (err)
                    console.error(err);
            });
            res.json({ large_tank: row.large_tank, small_tank: newSmall });
        });
    });
});
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${5000}`);
});
//# sourceMappingURL=server.js.map