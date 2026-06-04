const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const nodemailer = require('nodemailer');
const bodyParser = require('body-parser');

const app = express();
const PORT = 5003;

// 1. Middleware
app.use(cors());
// INCREASE LIMITS: This MUST come before your routes to handle large Base64 strings
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// 2. MySQL Connection Pool
const pool = mysql.createPool({
    host: 'auth-db1278.hstgr.io',
    user: 'u287260207_techpark_user',
    password: 'Oj26@Lead',
    database: 'u287260207_techpark_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});
const db = pool.promise();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'bluestonesoftwaredeveloper@gmail.com',
    pass: 'owmi gcga whox xoiz' // Your 16-character App Password
  },
  tls: {
    // This is the critical part that fixes your specific error
    rejectUnauthorized: false
  }
});

// Add this temporary check to see if it works immediately on startup
transporter.verify((error, success) => {
  if (error) {
    console.log("❌ Login Failed:", error.message);
  } else {
    console.log("✅ Mail Server is Online and Authenticated!");
  }
});

const bcrypt = require('bcrypt');

// --- ADMIN CREDENTIALS ROUTES ---

// 1. Get current admin info (excluding password)
app.get('/api/admin/profile', async (req, res) => {
    try {
        const [rows] = await db.query("SELECT id, username FROM admin_users LIMIT 1");
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch profile" });
    }
});

// 2. Update credentials
app.put('/api/admin/update', async (req, res) => {
    const { username, newPassword } = req.body;
    try {
        if (newPassword) {
            // Hash the password before saving!
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(newPassword, salt);
            await db.execute(
                "UPDATE admin_users SET username = ?, password = ? WHERE id = 1", 
                [username, hashedPassword]
            );
        } else {
            await db.execute("UPDATE admin_users SET username = ? WHERE id = 1", [username]);
        }
        res.json({ message: "Credentials updated successfully" });
    } catch (error) {
        res.status(500).json({ error: "Update failed" });
    }
});

// A. Contact Form Submission (Dual Email Version)
app.post('/submit-contact', async (req, res) => {
    try {
        const { name, email, phone, service, message } = req.body;

        // 1. Save to Database
        const query = `INSERT INTO leads (name, email, phone, service, message, form_type) VALUES (?, ?, ?, ?, ?, ?)`;
        const values = [name, email, phone, service || 'General Inquiry', message || null, 'CONTACT_FORM'];
        await db.execute(query, values);

        // 2. Email for ADMIN
        const adminMailOptions = {
            from: `"Bluestone WebBot" <bluestonesoftwaredeveloper@gmail.com>`,
            to: 'bluestonesoftwaredeveloper@gmail.com',
            subject: `🚀 New Lead: ${name}`,
            html: `
                <div style="font-family: Arial, sans-serif; border: 1px solid #ddd; padding: 20px;">
                    <h2 style="color: #1e293b;">New Website Inquiry</h2>
                    <p><strong>Customer:</strong> ${name}</p>
                    <p><strong>Service:</strong> ${service}</p>
                    <p><strong>Phone:</strong> ${phone}</p>
                    <p><strong>Email:</strong> ${email}</p>
                    <p><strong>Message:</strong> ${message}</p>
                    <hr>
                    <p style="font-size: 12px; color: #888;">Action required: Log in to the Admin Panel to approve this lead.</p>
                </div>
            `
        };

        // 3. Email for USER (Acknowledgment)
        const userMailOptions = {
            from: `"Bluestone Tech Park" <bluestonesoftwaredeveloper@gmail.com>`,
            to: email, // Sends to the address the user typed in the form
            subject: `Thank you for contacting Bluestone Tech Park!`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f8fafc;">
                    <h2 style="color: #2563eb;">Hello ${name},</h2>
                    <p>Thank you for reaching out to us. We have received your inquiry regarding <strong>${service}</strong>.</p>
                    <p>One of our consultants will review your message and get back to you within 24 hours.</p>
                    <br>
                    <p>Best Regards,<br><strong>Bluestone Support Team</strong></p>
                </div>
            `
        };

        // 4. Send both emails simultaneously
        await Promise.all([
            transporter.sendMail(adminMailOptions),
            transporter.sendMail(userMailOptions)
        ]);

        console.log(`📧 Emails sent to Admin and User (${email})`);
        res.status(200).json({ success: true, message: "Data saved and notifications sent" });

    } catch (error) {
        console.error("❌ Submission Error:", error);
        res.status(500).json({ error: error.message });
    }
});

// 3. Move Enquiry to Approved Leads (Update status)
app.patch('/api/enquiry/move/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        // This query updates the status so it disappears from 'Enquiry' 
        // and appears in 'AdminLeads' (because of the filter)
        const query = 'UPDATE leads SET form_type = "LEAD" WHERE id = ?';
        const [result] = await db.execute(query, [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Lead not found" });
        }

        res.json({ success: true, message: "Lead successfully approved and moved" });
    } catch (err) {
        console.error("Move Error:", err.message);
        res.status(500).json({ error: err.message });
    }
});

// Get Categories
// GET Categories
app.get('/api/categories', async (req, res) => {
    try {
        const [rows] = await db.query("SELECT * FROM categories ORDER BY name ASC");
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST Category
app.post('/api/categories', async (req, res) => {
    const { name } = req.body;
    try {
        await db.execute("INSERT INTO categories (name) VALUES (?)", [name]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT Category (EDIT) - FIXED: Now actually updates the DB
app.put('/api/categories/:id', async (req, res) => {
    const { id } = req.params;
    const { name } = req.body;
    try {
        const [result] = await db.execute(
            "UPDATE categories SET name = ? WHERE id = ?", 
            [name, id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Category not found" });
        }
        res.json({ success: true, message: "Updated successfully" });
    } catch (err) {
        console.error("Update Error:", err.message);
        res.status(500).json({ error: err.message });
    }
});

// DELETE Category - FIXED: Standardized path
// DELETE Category
app.delete('/api/categories/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const [result] = await db.execute("DELETE FROM categories WHERE id = ?", [id]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Category not found" });
        }
        
        res.json({ success: true, message: "Deleted successfully" });
    } catch (err) {
        console.error("Delete Error:", err.message);
        res.status(500).json({ error: err.message });
    }
});
// --- ROUTES ---

// 1. GET ALL SERVICES (Supports ?page=1&limit=10&admin=true)
app.get('/api/services', async (req, res) => {
    try {
        const result = await getPaginatedData('services', req);
        res.json(result);
    } catch (error) {
        console.error("Fetch Error:", error);
        res.status(500).json({ error: "Failed to fetch services" });
    }
});

// NEW: Toggle Service Status
app.patch('/api/services/status/:id', async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    try {
        await db.execute("UPDATE services SET status = ? WHERE id = ?", [status, id]);
        res.json({ success: true, message: "Status updated" });
    } catch (error) {
        res.status(500).json({ error: "Failed to update status" });
    }
});

// 2. ADD NEW SERVICE (For the Admin Panel)
app.post('/api/services', async (req, res) => {
    const { title, description, icon_name, image_base64 } = req.body;

    if (!title || !image_base64) {
        return res.status(400).json({ error: "Title and Image are required" });
    }

    try {
        const query = `INSERT INTO services (title, description, icon_name, image_base64) VALUES (?, ?, ?, ?)`;
        const [result] = await db.execute(query, [title, description, icon_name, image_base64]);
        
        res.status(201).json({ 
            success: true, 
            message: "Service published!", 
            serviceId: result.insertId 
        });
    } catch (error) {
        console.error("Insert Error:", error);
        res.status(500).json({ error: "Database insertion failed" });
    }
});

// DELETE: Remove a service (From Admin Panel Management)
app.delete('/api/services/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const [result] = await db.execute("DELETE FROM services WHERE id = ?", [id]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Service not found" });
        }
        
        res.json({ message: "Service deleted successfully" });
    } catch (error) {
        res.status(500).json({ error: "Failed to delete service" });
    }
});

app.put('/api/services/:id', async (req, res) => {
    const { id } = req.params;
    const { title, description, icon_name, image_base64 } = req.body;
    try {
        await db.execute(
            "UPDATE services SET title=?, description=?, icon_name=?, image_base64=? WHERE id=?",
            [title, description, icon_name, image_base64, id]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// C. Leads Management
app.get('/api/leads', async (req, res) => {
    try {
        const result = await getPaginatedData('leads', req);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete('/api/enquiry/:id', async (req, res) => {
    try {
        await db.execute('DELETE FROM leads WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// D. Courses
// --- ACADEMY COURSES ROUTES ---

// GET all courses (Supports ?page=1&limit=10&admin=true)
app.get('/api/courses', async (req, res) => {
    try {
        const result = await getPaginatedData('courses', req);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// NEW: Toggle Course Status
app.patch('/api/courses/status/:id', async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    try {
        await db.execute("UPDATE courses SET status = ? WHERE id = ?", [status, id]);
        res.json({ success: true, message: "Status updated" });
    } catch (error) {
        res.status(500).json({ error: "Failed to update status" });
    }
});

// POST a new course from AddCourses
app.post('/api/courses', async (req, res) => {
    const { title, category, description, icon_name } = req.body;
    try {
        const query = "INSERT INTO courses (title, category, description, icon_name) VALUES (?, ?, ?, ?)";
        await db.execute(query, [title, category, description, icon_name || 'Code']);
        res.status(201).json({ message: "Course added successfully" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// DELETE a course
app.delete('/api/courses/:id', async (req, res) => {
    try {
        await db.execute("DELETE FROM courses WHERE id = ?", [req.params.id]);
        res.json({ message: "Course deleted" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.put('/api/courses/:id', async (req, res) => {
    const { id } = req.params;
    const { title, category, description, icon_name } = req.body;
    try {
        await db.execute(
            "UPDATE courses SET title = ?, category = ?, description = ?, icon_name = ? WHERE id = ?",
            [title, category, description, icon_name, id]
        );
        res.json({ message: "Course updated successfully" });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.use(express.json({ limit: '50mb' })); // Allow large image uploads

// Upload or Update Media
// 1. Fetch Media by Section (Returns Array for Gallery)

app.get('/api/media/:section', async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM media_content WHERE section_key = ? ORDER BY id DESC", 
            [req.params.section]
        );
        // We return the full array so your frontend gallery can map over it
        res.json(rows); 
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Upload New Media (POST)
app.post('/api/media/upload', async (req, res) => {
    const { section_key, image_data, image_url, title } = req.body;
    try {
        const query = "INSERT INTO media_content (section_key, image_data, image_url, title) VALUES (?, ?, ?, ?)";
        const [result] = await db.execute(query, [section_key, image_data || null, image_url || null, title]);
        
        res.status(201).json({ success: true, id: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/// DELETE: Delete image by ID
app.delete('/api/media/delete/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const [result] = await db.query("DELETE FROM media_content WHERE id = ?", [id]);
        if (result.affectedRows > 0) {
            res.json({ message: "Deleted successfully" });
        } else {
            res.status(404).json({ error: "Image not found" });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT: Update existing image by ID
app.put('/api/media/update/:id', async (req, res) => {
    const { id } = req.params;
    const { section_key, image_data, image_url, title } = req.body;
    try {
        await db.query(
            "UPDATE media_content SET section_key = ?, image_data = ?, image_url = ?, title = ? WHERE id = ?",
            [section_key, image_data || null, image_url || null, title, id]
        );
        res.json({ message: "Updated successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get all dynamic tabs
app.get('/api/sections', async (req, res) => {
    try {
        const [rows] = await db.query("SELECT * FROM site_sections");
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});



// 4. Create Tables if they don't exist
const initDB = async () => {
    try {
        // Testimonials Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS testimonials (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                role VARCHAR(255),
                title VARCHAR(255),
                content TEXT NOT NULL,
                image_data LONGTEXT,
                status INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Projects Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS projects (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                category VARCHAR(100),
                image_data LONGTEXT,
                live_link VARCHAR(255),
                tech_stack TEXT,
                status INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Services Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS services (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                icon_name VARCHAR(100),
                image_base64 LONGTEXT,
                status INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Courses Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS courses (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                category VARCHAR(100),
                description TEXT,
                icon_name VARCHAR(100) DEFAULT 'Code',
                status INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Categories Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS categories (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL UNIQUE,
                status INT DEFAULT 1
            )
        `);

        // Media Content Table
        await db.execute(`
            CREATE TABLE IF NOT EXISTS media_content (
                id INT AUTO_INCREMENT PRIMARY KEY,
                section_key VARCHAR(100) NOT NULL,
                image_data LONGTEXT,
                image_url TEXT,
                title VARCHAR(255),
                status INT DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // --- AUTO-MIGRATION: Add 'status' column if it doesn't exist in existing tables ---
        const tables = ['testimonials', 'projects', 'services', 'courses', 'categories', 'media_content'];
        for (const table of tables) {
            const [columns] = await db.query(`SHOW COLUMNS FROM ${table} LIKE 'status'`);
            if (columns.length === 0) {
                console.log(`🚀 Adding 'status' column to ${table}...`);
                await db.execute(`ALTER TABLE ${table} ADD COLUMN status INT DEFAULT 1`);
            }
        }

        console.log("✅ Database Tables & Migrations Verified");
    } catch (err) {
        console.error("❌ Database Initialization Failed:", err.message);
    }
};
initDB();

// --- PAGINATION HELPER ---
const getPaginatedData = async (table, req) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 500; // Default to 500 if not specified (legacy support)
    const offset = (page - 1) * limit;
    const isAdmin = req.query.admin === 'true';

    // Base query: Admins see everything, public sees only status=1
    let whereClause = isAdmin ? "" : "WHERE status = 1";
    
    const [countRows] = await db.query(`SELECT COUNT(*) as total FROM ${table} ${whereClause}`);
    const total = countRows[0].total;

    const [rows] = await db.query(
        `SELECT * FROM ${table} ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [limit, offset]
    );

    return {
        data: rows,
        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        }
    };
};

// --- PROJECT ROUTES ---

// 1. GET ALL PROJECTS (Supports ?page=1&limit=10&admin=true)
app.get('/api/projects', async (req, res) => {
    try {
        const result = await getPaginatedData('projects', req);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch projects" });
    }
});

// NEW: Toggle Project Status
app.patch('/api/projects/status/:id', async (req, res) => {
    const { id } = req.params;
    const { status } = req.body; // Expecting 0 or 1
    try {
        await db.execute("UPDATE projects SET status = ? WHERE id = ?", [status, id]);
        res.json({ success: true, message: "Status updated" });
    } catch (error) {
        res.status(500).json({ error: "Failed to update status" });
    }
});

// 2. ADD NEW PROJECT
app.post('/api/projects', async (req, res) => {
    const { title, description, category, image_data, live_link, tech_stack } = req.body;
    try {
        const [result] = await db.execute(
            "INSERT INTO projects (title, description, category, image_data, live_link, tech_stack) VALUES (?, ?, ?, ?, ?, ?)",
            [title, description, category, image_data, live_link, tech_stack]
        );
        res.status(201).json({ message: "Project added", id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: "Failed to add project" });
    }
});

// 3. UPDATE PROJECT
app.put('/api/projects/:id', async (req, res) => {
    const { id } = req.params;
    const { title, description, category, image_data, live_link, tech_stack } = req.body;
    try {
        await db.execute(
            "UPDATE projects SET title = ?, description = ?, category = ?, image_data = ?, live_link = ?, tech_stack = ? WHERE id = ?",
            [title, description, category, image_data, live_link, tech_stack, id]
        );
        res.json({ message: "Project updated" });
    } catch (error) {
        res.status(500).json({ error: "Failed to update project" });
    }
});

// 4. DELETE PROJECT
app.delete('/api/projects/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await db.execute("DELETE FROM projects WHERE id = ?", [id]);
        res.json({ message: "Project deleted" });
    } catch (error) {
        res.status(500).json({ error: "Failed to delete project" });
    }
});

// --- TESTIMONIALS ROUTES ---

app.get('/api/testimonials', async (req, res) => {
    try {
        const result = await getPaginatedData('testimonials', req);
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// NEW: Toggle Testimonial Status
app.patch('/api/testimonials/status/:id', async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    try {
        await db.execute("UPDATE testimonials SET status = ? WHERE id = ?", [status, id]);
        res.json({ success: true, message: "Status updated" });
    } catch (error) {
        res.status(500).json({ error: "Failed to update status" });
    }
});

app.post('/api/testimonials', async (req, res) => {
    const { name, role, title, content, image_data } = req.body;
    try {
        const [result] = await db.execute(
            "INSERT INTO testimonials (name, role, title, content, image_data) VALUES (?, ?, ?, ?, ?)",
            [name, role, title, content, image_data]
        );
        res.status(201).json({ success: true, id: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/testimonials/:id', async (req, res) => {
    const { id } = req.params;
    const { name, role, title, content, image_data } = req.body;
    try {
        await db.execute(
            "UPDATE testimonials SET name=?, role=?, title=?, content=?, image_data=? WHERE id=?",
            [name, role, title, content, image_data, id]
        );
        res.json({ success: true, message: "Updated successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/testimonials/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await db.execute("DELETE FROM testimonials WHERE id = ?", [id]);
        res.json({ success: true, message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/stats', async (req, res) => {
    try {
        const [leads] = await db.execute('SELECT COUNT(*) as count FROM leads WHERE form_type = "LEAD"');
        const [enquiry] = await db.execute('SELECT COUNT(*) as count FROM leads WHERE form_type = "CONTACT_FORM"');
        const [courses] = await db.execute('SELECT COUNT(*) as count FROM courses');
        const [services] = await db.execute('SELECT COUNT(*) as count FROM services');
        const [projects] = await db.execute('SELECT COUNT(*) as count FROM projects');
        const [testimonials] = await db.execute('SELECT COUNT(*) as count FROM testimonials');

        res.json({
            leads: leads[0].count,
            enquiry: enquiry[0].count,
            courses: courses[0].count,
            services: services[0].count,
            projects: projects[0].count,
            testimonials: testimonials[0].count
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`🚀 Techpark Backend Active on Port ${PORT}`);
});