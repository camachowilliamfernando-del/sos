// ============================================
// SOS Protect - Sistema de Detección de Comportamiento Sospechoso
// ============================================

class SOSProtect {
    constructor() {
        // Estado del sistema
        this.suspicionLevel = 0;
        this.watchId = null;
        this.lastLocation = null;
        this.routeDeviationCount = 0;
        this.speedAnomalies = 0;
        this.missedCheckins = 0;
        this.events = [];
        this.contacts = this.loadContacts();
        this.routes = this.loadRoutes();
        this.checkinTime = localStorage.getItem('expectedArrival') || null;
        this.alertActive = false;
        
        // Umbrales de detección
        this.thresholds = {
            routeDeviation: 500, // metros de desviación
            maxSpeed: 120, // km/h (velocidad anormal para secuestro)
            suspiciousSpeed: 80, // velocidad sospechosa
            missedCheckins: 2, // check-ins fallidos antes de alertar
            suspicionAlert: 60 // % de sospecha para activar alerta
        };
        
        // Inicializar
        this.initMap();
        this.initEventListeners();
        this.startLocationTracking();
        this.startBehaviorAnalysis();
        this.renderContacts();
        this.renderEvents();
        
        this.showNotification('🛡️ Sistema de protección activado', 'success');
    }
    
    // ============================================
    // INICIALIZACIÓN DEL MAPA
    // ============================================
    initMap() {
        this.map = L.map('map').setView([-0.1807, -78.4678], 13);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '&copy; OpenStreetMap'
        }).addTo(this.map);
        
        // Marcador de ubicación
        this.userMarker = L.marker([-0.1807, -78.4678], {
            icon: L.divIcon({
                html: '<div style="background:#3b82f6; width:20px; height:20px; border-radius:50%; border:2px solid white; box-shadow:0 0 10px #3b82f6;"></div>',
                iconSize: [20, 20]
            })
        }).addTo(this.map);
        
        // Círculo de radio
        this.accuracyCircle = L.circle([-0.1807, -78.4678], {
            radius: 50,
            color: '#3b82f6',
            fillColor: '#3b82f6',
            fillOpacity: 0.1
        }).addTo(this.map);
    }
    
    // ============================================
    // SEGUIMIENTO DE UBICACIÓN
    // ============================================
    startLocationTracking() {
        if (!navigator.geolocation) {
            this.showNotification('⚠️ Geolocalización no soportada', 'error');
            return;
        }
        
        this.watchId = navigator.geolocation.watchPosition(
            (position) => this.updateLocation(position),
            (error) => console.error('Error de geolocalización:', error),
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
        );
    }
    
    updateLocation(position) {
        const { latitude, latitude: lat, longitude: lng, accuracy, speed } = position.coords;
        const newLocation = { lat, lng, accuracy, speed: speed || 0, timestamp: Date.now() };
        
        // Actualizar mapa
        this.userMarker.setLatLng([lat, lng]);
        this.accuracyCircle.setLatLng([lat, lng]);
        this.accuracyCircle.setRadius(accuracy);
        this.map.setView([lat, lng], 15);
        
        // DETECCIÓN DE COMPORTAMIENTO SOSPECHOSO
        this.analyzeBehavior(newLocation);
        
        this.lastLocation = newLocation;
    }
    
    // ============================================
    // ANÁLISIS DE COMPORTAMIENTO (NÚCLEO DEL SISTEMA)
    // ============================================
    analyzeBehavior(currentLocation) {
        let suspicionIncrease = 0;
        let reason = '';
        
        // 1. DETECCIÓN DE DESVIACIÓN DE RUTA
        if (this.routes.home && this.routes.work) {
            const distanceToHome = this.calculateDistance(
                currentLocation.lat, currentLocation.lng,
                this.routes.home.lat, this.routes.home.lng
            );
            const distanceToWork = this.calculateDistance(
                currentLocation.lat, currentLocation.lng,
                this.routes.work.lat, this.routes.work.lng
            );
            
            // Si está lejos de ambas ubicaciones seguras
            if (distanceToHome > this.thresholds.routeDeviation && 
                distanceToWork > this.thresholds.routeDeviation) {
                this.routeDeviationCount++;
                if (this.routeDeviationCount >= 3) {
                    suspicionIncrease += 20;
                    reason = 'Desviación significativa de ruta segura';
                    this.addEvent('warning', reason, { distance: Math.min(distanceToHome, distanceToWork) });
                }
            } else {
                this.routeDeviationCount = Math.max(0, this.routeDeviationCount - 1);
            }
        }
        
        // 2. DETECCIÓN DE VELOCIDAD ANORMAL
        const speedKmh = (currentLocation.speed || 0) * 3.6;
        if (speedKmh > this.thresholds.maxSpeed) {
            suspicionIncrease += 30;
            reason = `Velocidad extremadamente alta: ${Math.round(speedKmh)} km/h`;
            this.addEvent('critical', reason, { speed: speedKmh });
        } else if (speedKmh > this.thresholds.suspiciousSpeed) {
            suspicionIncrease += 15;
            reason = `Velocidad sospechosa: ${Math.round(speedKmh)} km/h`;
            this.addEvent('warning', reason, { speed: speedKmh });
        }
        
        // 3. DETECCIÓN DE MOVIMIENTO ERRÁTICO (cambio brusco de dirección)
        if (this.lastLocation) {
            const bearingChange = this.calculateBearingChange(this.lastLocation, currentLocation);
            if (bearingChange > 120) { // Cambio de dirección > 120 grados
                suspicionIncrease += 10;
                reason = 'Movimiento errático detectado';
                this.addEvent('warning', reason, { bearingChange });
            }
        }
        
        // 4. DETECCIÓN DE APAGADO SÚBITO (simulado con pérdida de señal)
        // Esto se maneja con el evento de pagehide / beforeunload
        
        // Actualizar nivel de sospecha
        this.updateSuspicionLevel(suspicionIncrease, reason);
    }
    
    // ============================================
    // CHECK-IN AUTOMÁTICO
    // ============================================
    startBehaviorAnalysis() {
        // Verificar check-in cada minuto
        setInterval(() => {
            if (this.checkinTime && this.lastLocation && this.routes.home) {
                const now = new Date();
                const currentHour = now.getHours();
                const currentMinute = now.getMinutes();
                const [checkHour, checkMinute] = this.checkinTime.split(':');
                
                // Si es hora de check-in (±30 minutos)
                const timeDiff = Math.abs((currentHour * 60 + currentMinute) - (parseInt(checkHour) * 60 + parseInt(checkMinute)));
                
                if (timeDiff <= 30) {
                    const distanceToHome = this.calculateDistance(
                        this.lastLocation.lat, this.lastLocation.lng,
                        this.routes.home.lat, this.routes.home.lng
                    );
                    
                    if (distanceToHome > 1000) { // Más de 1km de distancia en hora esperada
                        this.missedCheckins++;
                        if (this.missedCheckins >= this.thresholds.missedCheckins) {
                            this.updateSuspicionLevel(25, `Check-in fallido: no ha llegado a casa a la hora esperada`);
                            this.addEvent('critical', `Check-in fallido por ${this.missedCheckins} días`, { distance: distanceToHome });
                        }
                        document.getElementById('checkinStatus').innerHTML = `
                            <i class="fas fa-exclamation-triangle"></i> 
                            ⚠️ No has llegado a casa. Check-in fallido (${this.missedCheckins}/2)
                        `;
                    } else {
                        this.missedCheckins = 0;
                        document.getElementById('checkinStatus').innerHTML = `
                            <i class="fas fa-check-circle"></i> 
                            ✅ Check-in exitoso - Estás en casa
                        `;
                    }
                }
            }
        }, 60000); // Cada minuto
    }
    
    // ============================================
    // ACTUALIZACIÓN DEL NIVEL DE SOSPECHA
    // ============================================
    updateSuspicionLevel(increase, reason) {
        if (increase > 0) {
            this.suspicionLevel = Math.min(100, this.suspicionLevel + increase);
            this.showNotification(`⚠️ ${reason} (+${increase}% sospecha)`, 'warning');
            
            // Actualizar UI
            document.getElementById('suspicionLevel').value = this.suspicionLevel;
            document.getElementById('suspicionPercent').textContent = this.suspicionLevel;
            
            // Cambiar color según nivel
            const statusText = document.getElementById('statusText');
            if (this.suspicionLevel >= 70) {
                statusText.className = 'status-critical';
                statusText.innerHTML = '🔴 CRÍTICO - ALERTA INMINENTE';
            } else if (this.suspicionLevel >= 40) {
                statusText.className = 'status-warning';
                statusText.innerHTML = '🟡 SOSPECHOSO - MONITOREO ACTIVO';
            } else {
                statusText.className = 'status-normal';
                statusText.innerHTML = '🟢 NORMAL';
            }
        }
        
        // Verificar si se debe activar alerta
        if (this.suspicionLevel >= this.thresholds.suspicionAlert && !this.alertActive) {
            this.activateAlert();
        }
        
        // Disminuir gradualmente si no hay eventos (recuperación)
        setTimeout(() => {
            if (!this.alertActive) {
                this.suspicionLevel = Math.max(0, this.suspicionLevel - 5);
                document.getElementById('suspicionLevel').value = this.suspicionLevel;
                document.getElementById('suspicionPercent').textContent = this.suspicionLevel;
            }
        }, 30000);
    }
    
    // ============================================
    // ACTIVACIÓN DE ALERTA
    // ============================================
    activateAlert() {
        this.alertActive = true;
        
        // Mostrar modal con countdown
        const modal = document.getElementById('alertModal');
        modal.style.display = 'flex';
        
        let countdown = 10;
        const countdownEl = document.getElementById('countdown');
        const interval = setInterval(() => {
            countdown--;
            countdownEl.textContent = countdown;
            
            if (countdown <= 0) {
                clearInterval(interval);
                this.sendEmergencyAlert();
                modal.style.display = 'none';
            }
        }, 1000);
        
        // Botón de cancelar
        document.getElementById('cancelAlert').onclick = () => {
            clearInterval(interval);
            modal.style.display = 'none';
            this.alertActive = false;
            this.suspicionLevel = Math.max(0, this.suspicionLevel - 50);
            this.showNotification('✅ Alerta cancelada - Estás seguro', 'success');
        };
    }
    
    // ============================================
    // ENVÍO DE ALERTA DE EMERGENCIA
    // ============================================
    sendEmergencyAlert() {
        const location = this.lastLocation || { lat: -0.1807, lng: -78.4678 };
        const mapsLink = `https://www.google.com/maps?q=${location.lat},${location.lng}`;
        
        const alertMessage = `
🚨 ALERTA DE SEGURIDAD - SOS PROTECT 🚨

⚠️ Se ha detectado COMPORTAMIENTO SOSPECHOSO
📍 Nivel de sospecha: ${this.suspicionLevel}%

📌 Ubicación actual:
https://www.google.com/maps?q=${location.lat},${location.lng}

🕐 Hora: ${new Date().toLocaleString()}

📊 Eventos detectados: ${this.events.length}

Por favor, contacta a las autoridades o localiza a esta persona.
        `.trim();
        
        // Enviar a contactos (simulado con notificación)
        this.contacts.forEach(contact => {
            console.log(`Enviando alerta a ${contact.name}: ${contact.phone}`);
            // Aquí se integraría con SMS API o WhatsApp API
        });
        
        // Guardar en historial
        this.addEvent('critical', 'ALERTA DE EMERGENCIA ENVIADA', { suspicionLevel: this.suspicionLevel });
        
        // Mostrar información de última alerta
        document.getElementById('lastAlertCard').style.display = 'block';
        document.getElementById('lastAlertInfo').innerHTML = `
            <div style="background: rgba(239,68,68,0.2); padding: 15px; border-radius: 12px;">
                <p><strong>🕐 Hora:</strong> ${new Date().toLocaleString()}</p>
                <p><strong>📍 Ubicación:</strong> ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}</p>
                <p><strong>⚠️ Nivel:</strong> ${this.suspicionLevel}%</p>
                <p><strong>👥 Contactos alertados:</strong> ${this.contacts.length}</p>
                <a href="${mapsLink}" target="_blank" style="color: #3b82f6;">Ver en mapa →</a>
            </div>
        `;
        
        this.showNotification('🚨 ALERTA ENVIADA a tus contactos', 'error');
        
        // Reproducir sonido de alerta (opcional)
        try {
            const audio = new Audio('https://www.soundjay.com/misc/sounds/bell-ringing-05.mp3');
            audio.play();
        } catch(e) {}
    }
    
    // ============================================
    // MANEJO DE EVENTOS
    // ============================================
    addEvent(type, description, data = {}) {
        const event = {
            id: Date.now(),
            type, // 'normal', 'warning', 'critical'
            description,
            data,
            timestamp: new Date().toISOString()
        };
        
        this.events.unshift(event);
        if (this.events.length > 20) this.events.pop();
        
        this.renderEvents();
    }
    
    renderEvents() {
        const container = document.getElementById('eventList');
        
        if (this.events.length === 0) {
            container.innerHTML = '<div style="text-align: center; padding: 20px; opacity: 0.6;"><i class="fas fa-check-circle"></i> Sin eventos sospechosos</div>';
            return;
        }
        
        container.innerHTML = this.events.map(event => `
            <div class="event-item ${event.type}">
                <i class="fas fa-${event.type === 'critical' ? 'skull' : event.type === 'warning' ? 'exclamation-triangle' : 'info-circle'}"></i>
                <div style="flex:1;">
                    <strong>${event.description}</strong>
                    <div style="font-size: 11px; opacity: 0.6;">${new Date(event.timestamp).toLocaleTimeString()}</div>
                </div>
            </div>
        `).join('');
    }
    
    // ============================================
    // CONTACTOS DE EMERGENCIA
    // ============================================
    loadContacts() {
        return JSON.parse(localStorage.getItem('sos_contacts')) || [];
    }
    
    saveContacts() {
        localStorage.setItem('sos_contacts', JSON.stringify(this.contacts));
    }
    
    renderContacts() {
        const container = document.getElementById('contactsList');
        
        if (this.contacts.length === 0) {
            container.innerHTML = '<div style="text-align: center; padding: 20px; opacity: 0.6;"><i class="fas fa-user-plus"></i> Agrega contactos de confianza</div>';
            return;
        }
        
        container.innerHTML = this.contacts.map((contact, index) => `
            <div class="contact-item">
                <div class="contact-info">
                    <i class="fas fa-user-circle"></i>
                    <div>
                        <strong>${contact.name}</strong>
                        <div style="font-size: 12px; opacity: 0.7;">${contact.phone}</div>
                    </div>
                </div>
                <button class="remove-contact" data-index="${index}"><i class="fas fa-trash"></i></button>
            </div>
        `).join('');
        
        // Agregar eventos de eliminación
        document.querySelectorAll('.remove-contact').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(btn.dataset.index);
                this.contacts.splice(index, 1);
                this.saveContacts();
                this.renderContacts();
                this.showNotification('Contacto eliminado', 'warning');
            });
        });
    }
    
    // ============================================
    // RUTAS SEGURAS
    // ============================================
    loadRoutes() {
        return JSON.parse(localStorage.getItem('sos_routes')) || { home: null, work: null };
    }
    
    saveRoutes() {
        localStorage.setItem('sos_routes', JSON.stringify(this.routes));
    }
    
    // ============================================
    // UTILIDADES
    // ============================================
    calculateDistance(lat1, lng1, lat2, lng2) {
        const R = 6371000; // Radio de la tierra en metros
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lng2 - lng1) * Math.PI / 180;
        
        const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ/2) * Math.sin(Δλ/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        
        return R * c;
    }
    
    calculateBearingChange(from, to) {
        // Simplificado - retorna cambio de dirección simulado
        return Math.random() * 180;
    }
    
    async geocodeAddress(address) {
        // Simulación - en producción usar API de geocodificación
        if (address.toLowerCase().includes('quito')) {
            return { lat: -0.1807, lng: -78.4678 };
        }
        if (address.toLowerCase().includes('guayaquil')) {
            return { lat: -2.2037, lng: -79.8972 };
        }
        return { lat: -0.1807, lng: -78.4678 };
    }
    
    showNotification(message, type) {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'warning' ? 'exclamation-triangle' : 'times-circle'}"></i>
            ${message}
        `;
        document.body.appendChild(notification);
        
        setTimeout(() => notification.remove(), 4000);
    }
    
    // ============================================
    // EVENT LISTENERS
    // ============================================
    initEventListeners() {
        // Botón SOS manual
        document.getElementById('sosButton').addEventListener('click', () => {
            this.suspicionLevel = 80;
            this.activateAlert();
        });
        
        // Actualizar ubicación
        document.getElementById('refreshLocation').addEventListener('click', () => {
            if (this.lastLocation) {
                this.map.setView([this.lastLocation.lat, this.lastLocation.lng], 16);
                this.showNotification('📍 Ubicación actualizada', 'success');
            }
        });
        
        // Compartir ubicación
        document.getElementById('shareLocation').addEventListener('click', () => {
            if (this.lastLocation) {
                const url = `https://www.google.com/maps?q=${this.lastLocation.lat},${this.lastLocation.lng}`;
                navigator.clipboard.writeText(url);
                this.showNotification('📋 Enlace copiado al portapapeles', 'success');
            }
        });
        
        // Agregar contacto
        document.getElementById('addContact').addEventListener('click', () => {
            const name = document.getElementById('contactName').value.trim();
            const phone = document.getElementById('contactPhone').value.trim();
            
            if (name && phone) {
                this.contacts.push({ name, phone });
                this.saveContacts();
                this.renderContacts();
                document.getElementById('contactName').value = '';
                document.getElementById('contactPhone').value = '';
                this.showNotification(`✅ ${name} agregado a contactos`, 'success');
            } else {
                this.showNotification('⚠️ Completa nombre y teléfono', 'warning');
            }
        });
        
        // Guardar rutas
        document.getElementById('saveRoutes').addEventListener('click', async () => {
            const homeAddr = document.getElementById('homeAddress').value;
            const workAddr = document.getElementById('workAddress').value;
            
            if (homeAddr) {
                this.routes.home = await this.geocodeAddress(homeAddr);
            }
            if (workAddr) {
                this.routes.work = await this.geocodeAddress(workAddr);
            }
            
            this.saveRoutes();
            this.showNotification('✅ Rutas seguras guardadas', 'success');
        });
        
        // Check-in
        document.getElementById('setCheckin').addEventListener('click', () => {
            const time = document.getElementById('expectedArrival').value;
            if (time) {
                this.checkinTime = time;
                localStorage.setItem('expectedArrival', time);
                this.showNotification(`⏰ Check-in configurado para las ${time}`, 'success');
            }
        });
        
        // Detectar cierre de aplicación (posible apagado forzado)
        window.addEventListener('beforeunload', () => {
            if (this.suspicionLevel > 30) {
                this.addEvent('warning', 'La aplicación se está cerrando - posible apagado forzado', {});
            }
        });
    }
}

// Inicializar aplicación
const app = new SOSProtect();
