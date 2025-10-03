/**
 * Authentication routes
 */

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const router = express.Router();

// Login route
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // Get user from database
    const result = await pool.query(
      'SELECT * FROM users WHERE email = $1 AND status = $2',
      [email, 'active']
    );
    
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const user = result.rows[0];
    
    // Check password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Update last login
    await pool.query(
      'UPDATE users SET last_login = NOW() WHERE id = $1',
      [user.id]
    );
    
    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'your_jwt_secret_here',
      { expiresIn: '24h' }
    );
    
    // Return user data without password and with combined name field
    const { password_hash, first_name, last_name, ...userData } = user;
    const userResponse = {
      ...userData,
      name: `${first_name} ${last_name}`.trim()
    };
    
    res.json({
      user: userResponse,
      token,
      message: 'Login successful'
    });
    
  } catch (err) {
    
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Register route
router.post('/register', async (req, res) => {
  try {
    const { email, password, name, role = 'student' } = req.body;
    
    // Split name into first and last name
    const nameParts = name ? name.trim().split(' ') : ['', ''];
    const first_name = nameParts[0] || '';
    const last_name = nameParts.slice(1).join(' ') || '';
    
    // Check if user exists
    const existingUser = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'User already exists' });
    }
    
    // Hash password
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);
    
    // Create user
    const result = await pool.query(`
      INSERT INTO users (email, password_hash, first_name, last_name, role)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, email, first_name, last_name, role, status, created_at
    `, [email, password_hash, first_name, last_name, role]);
    
    // Return user with combined name field
    const user = {
      ...result.rows[0],
      name: `${result.rows[0].first_name} ${result.rows[0].last_name}`.trim()
    };
    
    res.status(201).json({
      user,
      message: 'User created successfully'
    });
    
  } catch (err) {
    
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Verify token route
router.post('/verify', async (req, res) => {
  try {
    const { token } = req.body;
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret_here');
    
    const result = await pool.query(
      'SELECT id, email, first_name, last_name, role, status FROM users WHERE id = $1',
      [decoded.userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    
    // Return user with combined name field
    const user = {
      ...result.rows[0],
      name: `${result.rows[0].first_name} ${result.rows[0].last_name}`.trim()
    };
    
    res.json({ user });
    
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
});

module.exports = router;