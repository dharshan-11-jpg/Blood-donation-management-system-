-- =============================================================================
-- ZERO-G ORBITAL MEDICAL EXTENSION: DATABASE SCHEMA
-- =============================================================================
-- Purpose: Extends the BloodFlow system for microgravity environmental factors,
-- radiation monitoring, and orbital logistics.
-- =============================================================================

-- 1. ORBITAL MODULES (Nodes)
-- Tracks the different sections of the facility/station.
CREATE TABLE IF NOT EXISTS orbital_modules (
    module_id INT AUTO_INCREMENT PRIMARY KEY,
    module_name VARCHAR(100) NOT NULL,
    module_type ENUM('Medical', 'Storage', 'Habitat', 'Laboratory', 'Docking') NOT NULL,
    current_pressure DECIMAL(10,2), -- kPa
    radiation_shielding_grade VARCHAR(10), -- e.g., 'A1', 'B2'
    status ENUM('Pressurized', 'Depressurized', 'Isolated', 'Maintenance') DEFAULT 'Pressurized',
    connectivity_map JSON, -- Stores adjacency to other modules for routing
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. ZERO-G DONOR PHYSIOLOGY (Extension of Donor)
-- Tracks space-specific physiological changes.
CREATE TABLE IF NOT EXISTS zerog_donor_profiles (
    profile_id INT AUTO_INCREMENT PRIMARY KEY,
    donor_id INT NOT NULL,
    days_in_orbit INT DEFAULT 0,
    hemolysis_risk_factor DECIMAL(5,2) DEFAULT 0.00, -- Potential for red blood cell breakdown
    anemia_risk_level ENUM('Low', 'Moderate', 'High', 'Critical') DEFAULT 'Low',
    cumulative_radiation_exposure DECIMAL(10,4) DEFAULT 0.0000, -- Millisieverts (mSv)
    bone_density_index DECIMAL(5,2),
    fluid_shift_status ENUM('Normal', 'Compensated', 'Cephalad-Shift') DEFAULT 'Normal',
    last_fitness_validation DATE,
    FOREIGN KEY (donor_id) REFERENCES donor(donor_id) ON DELETE CASCADE,
    UNIQUE KEY (donor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. ORBITAL BLOOD STORAGE LOGS (Extension of Blood)
-- Tracks environmental history of each stored blood unit.
CREATE TABLE IF NOT EXISTS zerog_blood_unit_metadata (
    metadata_id INT AUTO_INCREMENT PRIMARY KEY,
    blood_id INT NOT NULL,
    module_id INT NOT NULL,
    current_radiation_mSv DECIMAL(10,4) DEFAULT 0.0000,
    storage_temp_stability DECIMAL(5,2) DEFAULT 100.00, -- Percentage of time in target range
    cryo_protocol_type VARCHAR(50), -- e.g., 'Rapid-Freeze-Z'
    hemolysis_check_value DECIMAL(5,2) DEFAULT 0.00, -- Actual measured lysis
    vibration_exposure_score DECIMAL(5,2) DEFAULT 0.00, -- Impact from module maneuvers
    expiry_reason_orbital ENUM('Normal', 'Radiation-Degradation', 'Pressure-Rupture', 'Hemolysis-Threshold') DEFAULT 'Normal',
    FOREIGN KEY (blood_id) REFERENCES blood(blood_id) ON DELETE CASCADE,
    FOREIGN KEY (module_id) REFERENCES orbital_modules(module_id),
    UNIQUE KEY (blood_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. TRANSFUSION SAFETY & FLUID DYNAMICS
-- Log for managing the actual transfusion process in microgravity.
CREATE TABLE IF NOT EXISTS zerog_transfusion_logs (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    blood_id INT NOT NULL,
    patient_id INT NOT NULL,
    start_time DATETIME,
    end_time DATETIME,
    bubble_trap_status ENUM('Clear', 'Warning', 'Intervention-Required') DEFAULT 'Clear',
    pulsatile_pressure_kpa DECIMAL(10,2),
    ultrasonic_flow_rate DECIMAL(10,2), -- mL/min
    pressure_compensation_active BOOLEAN DEFAULT TRUE,
    complications_noted TEXT,
    FOREIGN KEY (blood_id) REFERENCES blood(blood_id),
    FOREIGN KEY (patient_id) REFERENCES patient(patient_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. ORBITAL TRANSFER LOGISTICS
-- Tracking blood movement between modules.
CREATE TABLE IF NOT EXISTS orbital_transfers (
    transfer_id INT AUTO_INCREMENT PRIMARY KEY,
    blood_id INT NOT NULL,
    from_module_id INT NOT NULL,
    to_module_id INT NOT NULL,
    transfer_method ENUM('Robotic-Arm', 'Airlock-Shuttle', 'Hand-Carry', 'Pneumatic-Tube') NOT NULL,
    estimated_arrival DATETIME,
    actual_arrival DATETIME,
    vibration_logged BOOLEAN DEFAULT FALSE,
    transfer_status ENUM('In-Transit', 'Completed', 'Aborted', 'Quarantined') DEFAULT 'In-Transit',
    FOREIGN KEY (blood_id) REFERENCES blood(blood_id),
    FOREIGN KEY (from_module_id) REFERENCES orbital_modules(module_id),
    FOREIGN KEY (to_module_id) REFERENCES orbital_modules(module_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- PROCEDURE: sp_match_orbital_blood
DELIMITER //
CREATE PROCEDURE sp_match_orbital_blood(IN p_blood_type VARCHAR(5), IN p_target_module_id INT)
BEGIN
    SELECT 
        b.blood_id, 
        b.blood_type, 
        m.module_name,
        z.current_radiation_mSv,
        ABS(m.module_id - p_target_module_id) as orbital_distance_score
    FROM blood b
    JOIN zerog_blood_unit_metadata z ON b.blood_id = z.blood_id
    JOIN orbital_modules m ON z.module_id = m.module_id
    WHERE b.blood_type = p_blood_type
      AND b.status = 'Available'
      AND z.hemolysis_check_value < 0.5
    ORDER BY orbital_distance_score ASC, z.current_radiation_mSv ASC;
END //
DELIMITER ;
