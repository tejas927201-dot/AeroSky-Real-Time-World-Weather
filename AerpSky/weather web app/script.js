/* ==========================================================================
   AeroSky JavaScript - Interactive Logic, API Calls, and Fluid Animations
   ========================================================================== */

// --- Global Application State ---
const state = {
    apiKey: localStorage.getItem('aerosky_api_key') || '',
    isCelsius: true,
    searchHistory: JSON.parse(localStorage.getItem('aerosky_history')) || [],
    favorites: JSON.parse(localStorage.getItem('aerosky_favorites')) || [],
    currentCityData: null,
    timezoneOffset: 0, // timezone offset in seconds
    timezoneInterval: null
};

// --- DOM Elements ---
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const locateBtn = document.getElementById('locate-btn');
const voiceSearchBtn = document.getElementById('voice-search-btn');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIconSun = document.getElementById('theme-icon-sun');
const themeIconMoon = document.getElementById('theme-icon-moon');
const apiConfigBtn = document.getElementById('api-config-btn');
const unitToggle = document.getElementById('unit-toggle');
const errorMessage = document.getElementById('error-message');
const errorText = document.getElementById('error-text');
const errorCloseBtn = document.getElementById('error-close-btn');

const weatherMainCard = document.getElementById('weather-main-card');
const cityNameDisplay = document.getElementById('city-name');
const favoriteBtn = document.getElementById('favorite-btn');
const weatherIcon = document.getElementById('weather-icon');
const tempDisplay = document.getElementById('temp-display');
const weatherDescription = document.getElementById('weather-description');
const feelsLikeDisplay = document.getElementById('feels-like-display');

const humidityVal = document.getElementById('humidity-val');
const windSpeedVal = document.getElementById('wind-speed-val');
const windDirVal = document.getElementById('wind-dir-val');
const pressureVal = document.getElementById('pressure-val');
const sunriseVal = document.getElementById('sunrise-val');
const sunsetVal = document.getElementById('sunset-val');

const forecastContainer = document.getElementById('forecast-container');
const favoritesList = document.getElementById('favorites-list');
const historyList = document.getElementById('history-list');
const clearHistoryBtn = document.getElementById('clear-history-btn');

const apiModal = document.getElementById('api-modal');
const apiCloseBtn = document.getElementById('modal-close-btn');
const apiKeyInput = document.getElementById('api-key-input');
const toggleKeyVisibility = document.getElementById('toggle-key-visibility');
const saveApiKeyBtn = document.getElementById('save-api-key-btn');
const cancelApiKeyBtn = document.getElementById('cancel-api-key-btn');

const loaderOverlay = document.getElementById('loader-overlay');
const speechToast = document.getElementById('speech-toast');
const speechTranscript = document.getElementById('speech-transcript');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // Initialize Lucide Icons
    if (window.lucide) {
        window.lucide.createIcons();
    }

    // Set Theme from localStorage or system preference
    const savedTheme = localStorage.getItem('aerosky_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeToggleUI(savedTheme);

    // Set Unit Switch from State
    const savedUnit = localStorage.getItem('aerosky_unit') || 'C';
    state.isCelsius = (savedUnit === 'C');
    unitToggle.checked = !state.isCelsius;

    // Render lists from storage
    renderSearchHistory();
    renderFavorites();

    // Check if API Key is configured
    if (!state.apiKey) {
        openApiModal();
    } else {
        // Attempt initial load with geolocation or last searched city or default
        loadInitialWeather();
    }

    // Start Real-time clock updating based on UTC
    startClock();

    // Setup Event Listeners
    setupEventListeners();
});

// --- Event Listeners Setup ---
function setupEventListeners() {
    // Search Form Submit
    searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const query = searchInput.value.trim();
        if (query) {
            performSearch(query);
        }
    });

    // Locate Me Button
    locateBtn.addEventListener('click', () => {
        if (navigator.geolocation) {
            showLoader(true, "Detecting location coordinates...");
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lon = position.coords.longitude;
                    fetchWeatherByCoords(lat, lon);
                },
                (error) => {
                    showLoader(false);
                    console.error("Geolocation error:", error);
                    let msg = "Could not detect location. Please search manually.";
                    if (error.code === error.PERMISSION_DENIED) {
                        msg = "Location permission denied. Please search manually.";
                    }
                    showError(msg);
                },
                { timeout: 8000 }
            );
        } else {
            showError("Geolocation is not supported by your browser.");
        }
    });

    // Voice Search Button
    voiceSearchBtn.addEventListener('click', startVoiceSearch);

    // Favorite Button Click
    favoriteBtn.addEventListener('click', toggleFavoriteCity);

    // Clear History Button
    clearHistoryBtn.addEventListener('click', () => {
        state.searchHistory = [];
        localStorage.setItem('aerosky_history', JSON.stringify(state.searchHistory));
        renderSearchHistory();
    });

    // Unit toggle switch
    unitToggle.addEventListener('change', () => {
        state.isCelsius = !unitToggle.checked;
        localStorage.setItem('aerosky_unit', state.isCelsius ? 'C' : 'F');
        if (state.currentCityData) {
            updateWeatherUI(state.currentCityData);
            updateForecastUI(state.forecastData);
        }
    });

    // Dark/Light Theme Button
    themeToggleBtn.addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('aerosky_theme', newTheme);
        updateThemeToggleUI(newTheme);
    });

    // API Configurations
    apiConfigBtn.addEventListener('click', openApiModal);
    apiCloseBtn.addEventListener('click', closeApiModal);
    cancelApiKeyBtn.addEventListener('click', closeApiModal);
    
    // Save API key
    saveApiKeyBtn.addEventListener('click', () => {
        const inputKey = apiKeyInput.value.trim();
        if (inputKey.length >= 32) {
            state.apiKey = inputKey;
            localStorage.setItem('aerosky_api_key', inputKey);
            closeApiModal();
            loadInitialWeather();
        } else {
            alert("Please enter a valid 32-character OpenWeatherMap API key.");
        }
    });

    // Toggle API Key Visibility
    toggleKeyVisibility.addEventListener('click', () => {
        const isPassword = apiKeyInput.type === 'password';
        apiKeyInput.type = isPassword ? 'text' : 'password';
        document.querySelector('#toggle-key-visibility [data-lucide="eye"]').classList.toggle('hidden', !isPassword);
        document.querySelector('#toggle-key-visibility [data-lucide="eye-off"]').classList.toggle('hidden', isPassword);
    });

    // Error Close Button
    errorCloseBtn.addEventListener('click', () => {
        errorMessage.classList.add('hidden');
    });
}

// --- API Weather Fetching Functions ---

async function performSearch(query) {
    if (!checkApiKey()) return;
    
    showLoader(true, `Searching weather for "${query}"...`);
    errorMessage.classList.add('hidden');

    try {
        // Fetch Current Weather
        const currentUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(query)}&appid=${state.apiKey}&units=metric`;
        const currentRes = await fetch(currentUrl);
        
        if (!currentRes.ok) {
            if (currentRes.status === 404) throw new Error("City not found. Please verify spelling.");
            if (currentRes.status === 401) throw new Error("Invalid API key. Please check your settings.");
            throw new Error("Failed to fetch current weather details.");
        }
        
        const currentData = await currentRes.json();

        // Fetch 5-Day Forecast
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(query)}&appid=${state.apiKey}&units=metric`;
        const forecastRes = await fetch(forecastUrl);
        
        if (!forecastRes.ok) throw new Error("Failed to fetch 5-day weather forecast.");
        const forecastData = await forecastRes.json();

        // Update State
        state.currentCityData = currentData;
        state.forecastData = forecastData;
        state.timezoneOffset = currentData.timezone;

        // Render UI
        updateWeatherUI(currentData);
        updateForecastUI(forecastData);
        
        // Add to search history
        addToSearchHistory(currentData.name);

        showLoader(false);
    } catch (err) {
        showLoader(false);
        showError(err.message);
    }
}

async function fetchWeatherByCoords(lat, lon) {
    if (!checkApiKey()) return;
    
    showLoader(true, "Fetching weather for detected coordinates...");
    errorMessage.classList.add('hidden');

    try {
        // Fetch Current Weather
        const currentUrl = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${state.apiKey}&units=metric`;
        const currentRes = await fetch(currentUrl);
        
        if (!currentRes.ok) {
            if (currentRes.status === 401) throw new Error("Invalid API Key. Please check your settings.");
            throw new Error("Failed to fetch weather for coordinates.");
        }
        
        const currentData = await currentRes.json();

        // Fetch 5-Day Forecast
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${state.apiKey}&units=metric`;
        const forecastRes = await fetch(forecastUrl);
        
        if (!forecastRes.ok) throw new Error("Failed to fetch 5-day weather forecast.");
        const forecastData = await forecastRes.json();

        // Update State
        state.currentCityData = currentData;
        state.forecastData = forecastData;
        state.timezoneOffset = currentData.timezone;

        // Render UI
        updateWeatherUI(currentData);
        updateForecastUI(forecastData);
        
        // Add to search history
        addToSearchHistory(currentData.name);

        showLoader(false);
    } catch (err) {
        showLoader(false);
        showError(err.message);
    }
}

// Load initial screen weather details
function loadInitialWeather() {
    // If there is a last searched city, use it; otherwise locate, otherwise search a default city
    if (state.searchHistory.length > 0) {
        performSearch(state.searchHistory[0]);
    } else {
        // Default fall back
        performSearch("New York");
    }
}

// --- UI Rendering Operations ---

function updateWeatherUI(data) {
    // 1. Set city header and favorite state
    cityNameDisplay.textContent = `${data.name}, ${data.sys.country}`;
    if (state.favorites.includes(data.name.toLowerCase())) {
        favoriteBtn.classList.add('active');
    } else {
        favoriteBtn.classList.remove('active');
    }

    // 2. Set weather condition details
    const weather = data.weather[0];
    weatherDescription.textContent = weather.description;
    
    // Set custom icon or OpenWeatherMap standard icon URL
    // To make this look premium, we can use styled icon rendering
    const iconCode = weather.icon;
    weatherIcon.src = `https://openweathermap.org/img/wn/${iconCode}@4x.png`;
    weatherIcon.alt = weather.description;

    // 3. Set temperatures based on unit state
    const tempC = data.main.temp;
    const feelsLikeC = data.main.feels_like;
    
    if (state.isCelsius) {
        tempDisplay.textContent = Math.round(tempC);
        feelsLikeDisplay.textContent = `${Math.round(feelsLikeC)}°C`;
        document.querySelectorAll('.temp-unit').forEach(el => el.textContent = '°C');
    } else {
        tempDisplay.textContent = Math.round(celsiusToFahrenheit(tempC));
        feelsLikeDisplay.textContent = `${Math.round(celsiusToFahrenheit(feelsLikeC))}°F`;
        document.querySelectorAll('.temp-unit').forEach(el => el.textContent = '°F');
    }

    // 4. Set secondary weather metrics
    humidityVal.textContent = `${data.main.humidity}%`;
    
    // Wind Speed conversion (m/s to mph if Imperial, or km/h if Metric)
    const windSpeedMps = data.wind.speed;
    if (state.isCelsius) {
        const windKmh = Math.round(windSpeedMps * 3.6);
        windSpeedVal.textContent = `${windKmh} km/h`;
    } else {
        const windMph = Math.round(windSpeedMps * 2.237);
        windSpeedVal.textContent = `${windMph} mph`;
    }
    
    // Wind direction angle to compass direction
    windDirVal.textContent = getWindDirection(data.wind.deg);
    pressureVal.textContent = `${data.main.pressure} hPa`;

    // Sunrise & Sunset calculations (factoring in timezone offset)
    sunriseVal.textContent = formatEpochTime(data.sys.sunrise, data.timezone);
    sunsetVal.textContent = formatEpochTime(data.sys.sunset, data.timezone);

    // 5. Update body style & particle effects based on weather condition
    updateAmbientEffects(weather.main.toLowerCase(), weather.id);
}

function updateForecastUI(data) {
    forecastContainer.innerHTML = '';
    
    const dailyForecasts = processForecastList(data.list);
    
    dailyForecasts.forEach(day => {
        const forecastItem = document.createElement('div');
        forecastItem.className = 'forecast-item';
        
        // Parse date for display
        const dateObj = new Date(day.date + 'T12:00:00'); // Midday target
        const dayName = dateObj.toLocaleDateString([], { weekday: 'short' });
        const dateStr = dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' });

        const minTemp = state.isCelsius ? Math.round(day.temp_min) : Math.round(celsiusToFahrenheit(day.temp_min));
        const maxTemp = state.isCelsius ? Math.round(day.temp_max) : Math.round(celsiusToFahrenheit(day.temp_max));
        const unit = state.isCelsius ? '°' : '°';

        forecastItem.innerHTML = `
            <span class="forecast-day" title="${dateStr}">${dayName}</span>
            <img class="forecast-icon" src="https://openweathermap.org/img/wn/${day.icon}.png" alt="${day.description}" />
            <span class="forecast-desc">${day.description}</span>
            <div class="forecast-temps">
                <span class="forecast-temp-max">${maxTemp}${unit}</span>
                <span class="forecast-temp-min">${minTemp}${unit}</span>
            </div>
        `;
        
        forecastContainer.appendChild(forecastItem);
    });

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// Group 3-hour forecasts into 5 distinct daily forecasts
function processForecastList(list) {
    const dailyData = {};
    
    list.forEach(item => {
        // item.dt_txt is formatted as "YYYY-MM-DD HH:MM:SS"
        const date = item.dt_txt.split(' ')[0];
        
        if (!dailyData[date]) {
            dailyData[date] = {
                temp_min: item.main.temp_min,
                temp_max: item.main.temp_max,
                forecasts: []
            };
        }
        
        // Update true daily min & max
        if (item.main.temp_min < dailyData[date].temp_min) {
            dailyData[date].temp_min = item.main.temp_min;
        }
        if (item.main.temp_max > dailyData[date].temp_max) {
            dailyData[date].temp_max = item.main.temp_max;
        }
        
        dailyData[date].forecasts.push(item);
    });
    
    const dates = Object.keys(dailyData).sort();
    const result = [];
    
    // Choose the forecast closest to noon (12:00:00) for daily conditions
    dates.forEach(date => {
        const dayData = dailyData[date];
        let closestToNoon = dayData.forecasts[0];
        let minDiff = Infinity;
        
        dayData.forecasts.forEach(f => {
            const timePart = f.dt_txt.split(' ')[1]; // e.g. "12:00:00"
            const hour = parseInt(timePart.split(':')[0]);
            const diff = Math.abs(hour - 12);
            if (diff < minDiff) {
                minDiff = diff;
                closestToNoon = f;
            }
        });
        
        result.push({
            date: date,
            temp_min: dayData.temp_min,
            temp_max: dayData.temp_max,
            icon: closestToNoon.weather[0].icon,
            description: closestToNoon.weather[0].description,
            main: closestToNoon.weather[0].main
        });
    });
    
    // Get up to 5 days
    return result.slice(0, 5);
}

// --- Dynamic Background & Particles ---

function updateAmbientEffects(condition, weatherId) {
    const body = document.body;
    const particleContainer = document.getElementById('weather-particles');
    
    // Reset classes
    body.className = '';
    particleContainer.innerHTML = '';
    
    // Terminate any previous electric lightning flashes
    if (state.lightningInterval) {
        clearInterval(state.lightningInterval);
        state.lightningInterval = null;
    }

    let mappedClass = 'weather-default';
    
    // Weather condition codes mapping
    if (weatherId >= 200 && weatherId < 300) {
        mappedClass = 'weather-storm';
        setupStormEffects(particleContainer);
    } else if ((weatherId >= 300 && weatherId < 400) || (weatherId >= 500 && weatherId < 600)) {
        mappedClass = 'weather-rain';
        setupRainEffects(particleContainer, weatherId >= 502 ? 65 : 35); // heavy rain spawns more drops
    } else if (weatherId >= 600 && weatherId < 700) {
        mappedClass = 'weather-snow';
        setupSnowEffects(particleContainer);
    } else if (weatherId === 800) {
        mappedClass = 'weather-clear';
        setupClearEffects(particleContainer);
    } else if (weatherId > 800 && weatherId < 900) {
        mappedClass = 'weather-clouds';
        setupCloudEffects(particleContainer);
    } else {
        // Atmospheric codes (Mist, Haze, Fog, etc)
        mappedClass = 'weather-clouds';
    }
    
    body.classList.add(mappedClass);
}

function setupRainEffects(container, count = 40) {
    for (let i = 0; i < count; i++) {
        const drop = document.createElement('div');
        drop.className = 'rain-drop';
        drop.style.left = `${Math.random() * 100}vw`;
        drop.style.animationDuration = `${0.6 + Math.random() * 0.7}s`;
        drop.style.animationDelay = `${Math.random() * 2}s`;
        container.appendChild(drop);
    }
}

function setupSnowEffects(container, count = 30) {
    for (let i = 0; i < count; i++) {
        const flake = document.createElement('div');
        flake.className = 'snow-flake';
        flake.style.left = `${Math.random() * 100}vw`;
        
        const size = `${3 + Math.random() * 5}px`;
        flake.style.width = size;
        flake.style.height = size;
        
        flake.style.animationDuration = `${3 + Math.random() * 3}s`;
        flake.style.animationDelay = `${Math.random() * 4}s`;
        container.appendChild(flake);
    }
}

function setupClearEffects(container) {
    const flare = document.createElement('div');
    flare.className = 'sun-flare';
    container.appendChild(flare);
}

function setupCloudEffects(container) {
    // Cloud container elements could be drifting blocks, styled inside container
    // We can add simple floating cloud circles in CSS
}

function setupStormEffects(container) {
    // Spawns rain + lightning flashing effect
    setupRainEffects(container, 50);
    
    // Simulate lightning flash by toggling class on body
    state.lightningInterval = setInterval(() => {
        // 25% chance of lightning flash
        if (Math.random() > 0.7) {
            document.body.style.filter = 'brightness(2.2) saturate(1.2)';
            setTimeout(() => {
                document.body.style.filter = 'brightness(2.7)';
                setTimeout(() => {
                    document.body.style.filter = '';
                }, 80);
            }, 60);
        }
    }, 4000);
}

// --- Voice Search (Web Speech API) ---

function startVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
        showError("Web Speech Voice Search is not supported in this browser. Please use Chrome/Edge.");
        return;
    }
    
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    
    recognition.onstart = () => {
        showSpeechToast(true);
        speechTranscript.textContent = '"Say a city name..."';
        voiceSearchBtn.classList.add('active-listening');
    };
    
    recognition.onresult = (event) => {
        const speechResult = event.results[0][0].transcript;
        speechTranscript.textContent = `"${speechResult}"`;
        searchInput.value = speechResult;
        
        // Wait briefly, then trigger search
        setTimeout(() => {
            showSpeechToast(false);
            performSearch(speechResult);
        }, 1200);
    };
    
    recognition.onerror = (event) => {
        console.error("Speech Recognition Error:", event.error);
        if (event.error === 'no-speech') {
            speechTranscript.textContent = "Error: No speech detected.";
        } else {
            speechTranscript.textContent = `Error: ${event.error}`;
        }
        setTimeout(() => showSpeechToast(false), 2000);
    };
    
    recognition.onend = () => {
        voiceSearchBtn.classList.remove('active-listening');
    };
    
    recognition.start();
}

function showSpeechToast(show) {
    if (show) {
        speechToast.classList.remove('hidden');
    } else {
        speechToast.classList.add('hidden');
    }
}

// --- Search History & Favorites Management ---

function addToSearchHistory(city) {
    const formattedCity = capitalizeWords(city);
    
    // Remove if already exists (to push to top)
    state.searchHistory = state.searchHistory.filter(c => c.toLowerCase() !== formattedCity.toLowerCase());
    
    // Add to front
    state.searchHistory.unshift(formattedCity);
    
    // Limit to 8 entries
    if (state.searchHistory.length > 8) {
        state.searchHistory.pop();
    }
    
    localStorage.setItem('aerosky_history', JSON.stringify(state.searchHistory));
    renderSearchHistory();
}

function renderSearchHistory() {
    historyList.innerHTML = '';
    
    if (state.searchHistory.length === 0) {
        historyList.innerHTML = '<li class="empty-list-msg">No search history</li>';
        return;
    }
    
    state.searchHistory.forEach(city => {
        const item = document.createElement('li');
        item.className = 'sidebar-item';
        
        item.innerHTML = `
            <span class="sidebar-item-name">${city}</span>
            <div class="sidebar-item-meta">
                <button class="delete-item-btn" title="Delete from history">
                    <i data-lucide="trash-2"></i>
                </button>
            </div>
        `;
        
        // Search when clicking item text
        item.querySelector('.sidebar-item-name').addEventListener('click', () => {
            searchInput.value = city;
            performSearch(city);
        });
        
        // Delete when clicking garbage icon
        item.querySelector('.delete-item-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            state.searchHistory = state.searchHistory.filter(c => c.toLowerCase() !== city.toLowerCase());
            localStorage.setItem('aerosky_history', JSON.stringify(state.searchHistory));
            renderSearchHistory();
        });
        
        historyList.appendChild(item);
    });
    
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

function toggleFavoriteCity() {
    if (!state.currentCityData) return;
    
    const cityName = state.currentCityData.name;
    const cityKey = cityName.toLowerCase();
    
    if (state.favorites.includes(cityKey)) {
        // Remove from favorites
        state.favorites = state.favorites.filter(c => c !== cityKey);
        favoriteBtn.classList.remove('active');
    } else {
        // Add to favorites
        state.favorites.push(cityKey);
        favoriteBtn.classList.add('active');
    }
    
    localStorage.setItem('aerosky_favorites', JSON.stringify(state.favorites));
    renderFavorites();
}

function renderFavorites() {
    favoritesList.innerHTML = '';
    
    if (state.favorites.length === 0) {
        favoritesList.innerHTML = '<li class="empty-list-msg">No favorite cities saved</li>';
        return;
    }
    
    state.favorites.forEach(cityKey => {
        const item = document.createElement('li');
        item.className = 'sidebar-item';
        
        const displayName = capitalizeWords(cityKey);
        
        item.innerHTML = `
            <span class="sidebar-item-name">${displayName}</span>
            <div class="sidebar-item-meta">
                <button class="delete-item-btn" title="Remove favorite">
                    <i data-lucide="x"></i>
                </button>
            </div>
        `;
        
        // Search when clicking item text
        item.querySelector('.sidebar-item-name').addEventListener('click', () => {
            searchInput.value = displayName;
            performSearch(displayName);
        });
        
        // Delete when clicking x icon
        item.querySelector('.delete-item-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            state.favorites = state.favorites.filter(c => c !== cityKey);
            localStorage.setItem('aerosky_favorites', JSON.stringify(state.favorites));
            
            // If the deleted favorite is current city, deactivate the star button
            if (state.currentCityData && state.currentCityData.name.toLowerCase() === cityKey) {
                favoriteBtn.classList.remove('active');
            }
            
            renderFavorites();
        });
        
        favoritesList.appendChild(item);
    });
    
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// --- Time and Date Calculations ---

function startClock() {
    // Tick local clock every 1 second
    if (state.timezoneInterval) clearInterval(state.timezoneInterval);
    
    updateTime(); // initial call
    state.timezoneInterval = setInterval(updateTime, 1000);
}

function updateTime() {
    const now = new Date();
    // Local device timezone offset in ms
    const systemOffsetMs = now.getTimezoneOffset() * 60000;
    const utcTimeMs = now.getTime() + systemOffsetMs;
    
    // Add searched city timezone offset (given in seconds by API)
    const targetLocalTime = new Date(utcTimeMs + (state.timezoneOffset * 1000));
    
    const timeOptions = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true };
    const dateOptions = { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' };
    
    document.getElementById('current-time').textContent = targetLocalTime.toLocaleTimeString([], timeOptions);
    document.getElementById('current-date').textContent = targetLocalTime.toLocaleDateString([], dateOptions);
}

// Format Unix timestamp into formatted HH:MM AM/PM local to the searched city
function formatEpochTime(epochSeconds, timezoneSecOffset) {
    const utcMs = epochSeconds * 1000;
    // We add the difference between our client local timezone and target city's offset
    const dateObj = new Date(utcMs);
    const systemOffsetMs = dateObj.getTimezoneOffset() * 60000;
    const targetTimeMs = utcMs + systemOffsetMs + (timezoneSecOffset * 1000);
    const targetDate = new Date(targetTimeMs);
    
    return targetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}

// --- Helper Functions ---

function celsiusToFahrenheit(c) {
    return (c * 9/5) + 32;
}

function getWindDirection(degree) {
    if (degree === undefined) return '--';
    const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const val = Math.floor((degree / 22.5) + 0.5);
    return directions[val % 16];
}

function capitalizeWords(str) {
    return str.replace(/\b\w/g, char => char.toUpperCase());
}

function checkApiKey() {
    if (!state.apiKey) {
        openApiModal();
        return false;
    }
    return true;
}

function openApiModal() {
    apiModal.classList.remove('hidden');
    apiKeyInput.value = state.apiKey;
}

function closeApiModal() {
    apiModal.classList.add('hidden');
}

function showLoader(visible, text = "Loading...") {
    if (visible) {
        document.querySelector('.loader-text').textContent = text;
        loaderOverlay.classList.remove('hidden');
    } else {
        loaderOverlay.classList.add('hidden');
    }
}

function showError(message) {
    errorText.textContent = message;
    errorMessage.classList.remove('hidden');
    
    // Auto hide after 8 seconds
    setTimeout(() => {
        errorMessage.classList.add('hidden');
    }, 8000);
}

function updateThemeToggleUI(theme) {
    if (theme === 'dark') {
        themeIconSun.classList.remove('hidden');
        themeIconMoon.classList.add('hidden');
    } else {
        themeIconSun.classList.add('hidden');
        themeIconMoon.classList.remove('hidden');
    }
}
