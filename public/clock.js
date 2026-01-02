// Получение элементов DOM
const hourHand = document.getElementById('hourHand');
const minuteHand = document.getElementById('minuteHand');
const secondHand = document.getElementById('secondHand');
const digitalTime = document.getElementById('digitalTime');
const dateDisplay = document.getElementById('dateDisplay');

// Настройки приложения
let appConfig = {
    photos: { slideshowInterval: 5000 },
    background: { video: 'red-square-video.mp4', image: 'red-square.jpg', snow: false },
    clock: { showAnalogClock: true, showDigitalClock: true, dial: 'kuranti.png' }
};

// Загрузка настроек
async function loadConfig() {
    try {
        const response = await fetch('/api/config');
        appConfig = await response.json();
        console.log('[CONFIG] Загружен конфиг:', JSON.stringify(appConfig, null, 2));
        console.log('[CONFIG] playVideoFullLength:', appConfig.photos?.playVideoFullLength);
        applyConfig();
    } catch (error) {
        console.error('[CONFIG] Ошибка загрузки конфига:', error);
        // Используем значения по умолчанию
        applyConfig();
    }
}

// Применение настроек
function applyConfig() {
    // Настройка фона
    const video = document.getElementById('backgroundVideo');
    const image = document.getElementById('backgroundImage');
    
    if (video && appConfig.background.video) {
        // Добавляем timestamp для предотвращения кэширования
        const timestamp = new Date().getTime();
        const separator = appConfig.background.video.includes('?') ? '&' : '?';
        const videoSrc = `${appConfig.background.video}${separator}_t=${timestamp}`;
        
        // Останавливаем текущее видео
        video.pause();
        video.currentTime = 0;
        
        // Обновляем источник видео
        video.innerHTML = `<source src="${videoSrc}" type="video/mp4">`;
        
        // Перезагружаем видео элемент
        video.load();
        
        // Пытаемся начать воспроизведение
        video.play().catch(err => {
            console.warn('Не удалось автоматически воспроизвести видео:', err);
        });
    }
    
    if (image && appConfig.background.image) {
        // Добавляем timestamp для предотвращения кэширования
        const timestamp = new Date().getTime();
        const separator = appConfig.background.image.includes('?') ? '&' : '?';
        image.style.backgroundImage = `url('${appConfig.background.image}${separator}_t=${timestamp}')`;
    }
    
    // Настройка отображения часов
    const clock = document.querySelector('.clock');
    if (clock) {
        clock.style.display = appConfig.clock.showAnalogClock ? 'block' : 'none';
    }
    
    // Настройка видимости цифровых часов
    const timeDisplay = document.querySelector('.time-display');
    if (timeDisplay) {
        timeDisplay.style.display = appConfig.clock.showDigitalClock ? 'block' : 'none';
    }
    
    // Настройка циферблата аналоговых часов
    const clockFace = document.querySelector('.clock-face');
    if (clockFace && appConfig.clock.dial) {
        clockFace.style.backgroundImage = `url('${appConfig.clock.dial}')`;
    }
    
    // Настройка падающего снега
    const snowflakes = document.querySelector('.snowflakes');
    if (snowflakes) {
        snowflakes.style.display = appConfig.background.snow ? 'block' : 'none';
    }
}

// Синхронизация времени с сервером
let serverTimeOffset = 0;

async function syncTime() {
    try {
        const response = await fetch('/api/time');
        const data = await response.json();
        const serverTime = new Date(data.moscow);
        const clientTime = new Date();
        serverTimeOffset = serverTime.getTime() - clientTime.getTime();
    } catch (error) {
        // Не удалось синхронизировать время с сервером, используется локальное время
        serverTimeOffset = 0;
    }
}

// Получение синхронизированного времени
function getSyncedTime() {
    return new Date(Date.now() + serverTimeOffset);
}

// Обновление часов
function updateClock() {
    const now = getSyncedTime();
    
    // Получение времени в часовом поясе Москвы
    const moscowTime = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Moscow' }));
    
    const hours = moscowTime.getHours();
    const minutes = moscowTime.getMinutes();
    const seconds = moscowTime.getSeconds();
    const milliseconds = moscowTime.getMilliseconds();
    
    // Вычисление углов для стрелок
    const secondAngle = (seconds * 6) + (milliseconds * 0.006); // 360 / 60 = 6 градусов
    const minuteAngle = (minutes * 6) + (seconds * 0.1); // 360 / 60 = 6 градусов
    const hourAngle = (hours % 12) * 30 + (minutes * 0.5); // 360 / 12 = 30 градусов
    
    // Применение поворота к стрелкам (все из центра)
    secondHand.style.transform = `translate(-50%, -100%) rotate(${secondAngle}deg)`;
    minuteHand.style.transform = `translate(-50%, -100%) rotate(${minuteAngle}deg)`;
    hourHand.style.transform = `translate(-50%, -100%) rotate(${hourAngle}deg)`;
    
    // Обновление цифрового времени
    const hoursStr = String(hours).padStart(2, '0');
    const minutesStr = String(minutes).padStart(2, '0');
    const secondsStr = String(seconds).padStart(2, '0');
    digitalTime.textContent = `${hoursStr}:${minutesStr}:${secondsStr}`;
    
    // Обновление даты
    const options = { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric',
        timeZone: 'Europe/Moscow'
    };
    dateDisplay.textContent = moscowTime.toLocaleDateString('ru-RU', options);
}

// Режимы фона
const BACKGROUND_MODES = {
    VIDEO: 'video',
    IMAGE: 'image',
    SLIDESHOW: 'slideshow'
};

let currentBackgroundMode = BACKGROUND_MODES.VIDEO;
let photosList = []; // Теперь массив объектов {path, date}
let currentPhotoIndex = 0;
let slideshowInterval = null;
let currentFolder = null;
let slideshowMode = 'auto'; // 'auto' или 'manual'
let preloadImages = []; // Массив для предзагрузки изображений
let videoMutedState = false; // Состояние звука видео (false = звук включен, true = выключен)

// Загрузка списка подпапок
async function loadFolders() {
    try {
        const response = await fetch('/api/photos/folders');
        const folders = await response.json();
        return folders;
    } catch (error) {
        return [];
    }
}

// Загрузка списка фотографий из конкретной папки
async function loadPhotos(folderName) {
    try {
        const url = folderName ? `/api/photos/${encodeURIComponent(folderName)}` : '/api/photos';
        const response = await fetch(url);
        photosList = await response.json();
        currentFolder = folderName;
        return photosList.length > 0;
    } catch (error) {
        return false;
    }
}

// Обновление стиля кнопки в зависимости от режима
function updateButtonStyle() {
    const btn = document.getElementById('backgroundToggleBtn');
    if (!btn) return;
    
    // Удаляем все классы режимов
    btn.classList.remove('mode-video', 'mode-image', 'mode-slideshow');
    
    // Добавляем класс текущего режима
    switch (currentBackgroundMode) {
        case BACKGROUND_MODES.VIDEO:
            btn.classList.add('mode-video');
            break;
        case BACKGROUND_MODES.IMAGE:
            btn.classList.add('mode-image');
            break;
        case BACKGROUND_MODES.SLIDESHOW:
            btn.classList.add('mode-slideshow');
            break;
    }
    
    // Показываем/скрываем кнопки управления слайд-шоу
    updateSlideshowControls();
}

// Обновление видимости кнопок управления слайд-шоу
function updateSlideshowControls() {
    const controls = document.getElementById('slideshowControls');
    if (!controls) return;
    
    if (currentBackgroundMode === BACKGROUND_MODES.SLIDESHOW) {
        controls.style.display = 'flex';
        updateSlideshowButtonsState();
    } else {
        controls.style.display = 'none';
    }
}

// Обновление состояния кнопок управления слайд-шоу
function updateSlideshowButtonsState() {
    const prevBtn = document.getElementById('slideshowPrevBtn');
    const nextBtn = document.getElementById('slideshowNextBtn');
    const playPauseBtn = document.getElementById('slideshowHandAutoBtn');
    const muteBtn = document.getElementById('slideshowMuteBtn');
    
    // Проверяем, является ли текущее медиа видео
    const currentMedia = photosList[currentPhotoIndex];
    let isVideo = false;
    
    if (currentMedia) {
        // Проверяем тип медиа
        if (currentMedia.type === 'video') {
            isVideo = true;
        } else if (currentMedia.path) {
            // Проверяем по расширению файла
            isVideo = /\.(mp4|webm)$/i.test(currentMedia.path);
        }
        
        // Дополнительная проверка: есть ли video элемент в слайд-шоу
        const slideshow = document.querySelector('.background-slideshow');
        if (slideshow) {
            const videoElement = slideshow.querySelector('video');
            if (videoElement && videoElement.style.display !== 'none') {
                isVideo = true;
            }
        }
    }
    
    // Показываем/скрываем кнопку Mute в зависимости от типа медиа
    if (muteBtn) {
        if (isVideo) {
            muteBtn.style.display = 'flex';
            updateMuteIcon();
        } else {
            muteBtn.style.display = 'none';
        }
    }
    
    // Показываем/скрываем кнопку управления воспроизведением видео
    const videoPlayPauseBtn = document.getElementById('slideshowVideoPlayPauseBtn');
    if (videoPlayPauseBtn) {
        if (isVideo) {
            videoPlayPauseBtn.style.display = 'flex';
            // Обновляем иконку в зависимости от состояния воспроизведения
            const slideshow = document.querySelector('.background-slideshow');
            if (slideshow) {
                const videoElement = slideshow.querySelector('video');
                if (videoElement) {
                    updateVideoPlayPauseIcon(!videoElement.paused);
                } else {
                    // Если видео еще не загружено, показываем иконку воспроизведения
                    updateVideoPlayPauseIcon(false);
                }
            }
        } else {
            videoPlayPauseBtn.style.display = 'none';
        }
    }
    
    // В ручном режиме кнопки "Назад" и "Вперед" активны
    if (slideshowMode === 'manual') {
        if (prevBtn) prevBtn.disabled = false;
        if (nextBtn) nextBtn.disabled = false;
        updatePlayPauseIcon(false); // Показываем иконку ручного режима (стрелки влево/вправо)
    } else {
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        updatePlayPauseIcon(true); // Показываем иконку автоматического режима (круговые стрелки)
    }
}

// Форматирование времени (секунды в MM:SS)
function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Настройка индикатора прогресса видео
function setupVideoProgress(videoElement) {
    const progressBar = document.getElementById('videoProgressBar');
    const progressFill = document.getElementById('videoProgressFill');
    const progressTrack = progressBar ? progressBar.querySelector('.video-progress-track') : null;
    
    if (!progressBar || !progressFill || !progressTrack) {
        return;
    }
    
    // Обновление прогресса при изменении времени
    const updateProgress = () => {
        if (videoElement.duration && !isNaN(videoElement.duration) && videoElement.duration > 0) {
            const percent = (videoElement.currentTime / videoElement.duration) * 100;
            progressFill.style.width = percent + '%';
        }
    };
    
    // Обработчик загрузки метаданных
    const onLoadedMetadata = () => {
        if (videoElement.duration && !isNaN(videoElement.duration) && videoElement.duration > 0) {
            progressFill.style.width = '0%';
        }
    };
    
    // Обработчик клика на полосе прогресса для перемотки
    const onProgressClick = (e) => {
        if (!videoElement.duration || isNaN(videoElement.duration) || videoElement.duration <= 0) {
            return;
        }
        
        const rect = progressTrack.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const percent = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
        const newTime = (percent / 100) * videoElement.duration;
        
        videoElement.currentTime = newTime;
        updateProgress();
    };
    
    // Удаляем старые обработчики (используем клон для очистки всех обработчиков)
    const oldUpdateProgress = videoElement._updateProgressHandler;
    const oldOnLoadedMetadata = videoElement._onLoadedMetadataHandler;
    const oldOnProgressClick = progressTrack._onProgressClickHandler;
    
    if (oldUpdateProgress) {
        videoElement.removeEventListener('timeupdate', oldUpdateProgress);
    }
    if (oldOnLoadedMetadata) {
        videoElement.removeEventListener('loadedmetadata', oldOnLoadedMetadata);
    }
    if (oldOnProgressClick) {
        progressTrack.removeEventListener('click', oldOnProgressClick);
    }
    
    // Сохраняем ссылки на обработчики
    videoElement._updateProgressHandler = updateProgress;
    videoElement._onLoadedMetadataHandler = onLoadedMetadata;
    progressTrack._onProgressClickHandler = onProgressClick;
    
    // Добавляем обработчики
    videoElement.addEventListener('timeupdate', updateProgress);
    videoElement.addEventListener('loadedmetadata', onLoadedMetadata);
    progressTrack.addEventListener('click', onProgressClick);
    
    // Обработчики для обновления иконки воспроизведения/паузы
    const onPlay = () => {
        updateVideoPlayPauseIcon(true);
    };
    const onPause = () => {
        updateVideoPlayPauseIcon(false);
    };
    
    // Удаляем старые обработчики, если они были
    const oldOnPlay = videoElement._onPlayHandler;
    const oldOnPause = videoElement._onPauseHandler;
    if (oldOnPlay) {
        videoElement.removeEventListener('play', oldOnPlay);
    }
    if (oldOnPause) {
        videoElement.removeEventListener('pause', oldOnPause);
    }
    
    // Сохраняем ссылки и добавляем новые обработчики
    videoElement._onPlayHandler = onPlay;
    videoElement._onPauseHandler = onPause;
    videoElement.addEventListener('play', onPlay);
    videoElement.addEventListener('pause', onPause);
    
    // Если метаданные уже загружены, вызываем обработчик сразу
    if (videoElement.readyState >= 1) {
        onLoadedMetadata();
    }
}

// Показ индикатора прогресса
function showVideoProgress() {
    const progressBar = document.getElementById('videoProgressBar');
    if (progressBar) {
        progressBar.style.display = 'flex';
        // Сбрасываем прогресс
        const progressFill = document.getElementById('videoProgressFill');
        if (progressFill) {
            progressFill.style.width = '0%';
        }
    }
}

// Скрытие индикатора прогресса
function hideVideoProgress() {
    const progressBar = document.getElementById('videoProgressBar');
    if (progressBar) {
        progressBar.style.display = 'none';
    }
}

// Обновление иконки Mute
function updateMuteIcon() {
    const icon = document.getElementById('muteIcon');
    const muteBtn = document.getElementById('slideshowMuteBtn');
    if (!icon || !muteBtn) return;
    
    const slideshow = document.querySelector('.background-slideshow');
    const videoElement = slideshow ? slideshow.querySelector('video') : null;
    
    if (videoElement) {
        const isMuted = videoElement.muted;
        if (isMuted) {
            // Иконка отключенного звука с косым крестом
            icon.innerHTML = `
                <path d="M8 12 L8 18 L12 18 L18 24 L18 6 L12 12 Z" fill="#d4af37"/>
                <line x1="20" y1="10" x2="28" y2="20" stroke="#d4af37" stroke-width="2" stroke-linecap="round"/>
                <line x1="20" y1="20" x2="28" y2="10" stroke="#d4af37" stroke-width="2" stroke-linecap="round"/>
            `;
            muteBtn.title = 'Включить звук';
        } else {
            // Иконка включенного звука
            icon.innerHTML = `
                <path d="M8 12 L8 18 L12 18 L18 24 L18 6 L12 12 Z" fill="#d4af37"/>
                <path d="M20 10 L24 14 L20 18 Z" fill="#d4af37"/>
                <path d="M24 10 L20 14 L24 18 Z" fill="#d4af37"/>
            `;
            muteBtn.title = 'Отключить звук';
        }
    }
}

// Обновление иконки пауза/играть для видео
function updateVideoPlayPauseIcon(isPlaying) {
    const icon = document.getElementById('playPauseVideoIcon');
    if (!icon) return;
    
    // Очищаем содержимое SVG
    icon.innerHTML = '';
    
    if (isPlaying) {
        // Иконка паузы
        const rect1 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect1.setAttribute('x', '10');
        rect1.setAttribute('y', '8');
        rect1.setAttribute('width', '4');
        rect1.setAttribute('height', '14');
        rect1.setAttribute('fill', '#d4af37');
        icon.appendChild(rect1);
        
        const rect2 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect2.setAttribute('x', '16');
        rect2.setAttribute('y', '8');
        rect2.setAttribute('width', '4');
        rect2.setAttribute('height', '14');
        rect2.setAttribute('fill', '#d4af37');
        icon.appendChild(rect2);
    } else {
        // Иконка воспроизведения (треугольник)
        const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        polygon.setAttribute('points', '12,8 12,22 22,15');
        polygon.setAttribute('fill', '#d4af37');
        icon.appendChild(polygon);
    }
}

// Обновление иконки ручной/автоматический режим
function updatePlayPauseIcon(isAuto) {
    const icon = document.getElementById('playHandAutoIcon');
    if (!icon) return;
    
    // Очищаем содержимое SVG
    icon.innerHTML = '';
    
    if (isAuto) {
        // Иконка автоматического режима (две кнопки воспроизведения)
        const path1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path1.setAttribute('d', 'M3 8.689c0-.864.933-1.406 1.683-.977l7.108 4.061a1.125 1.125 0 0 1 0 1.954l-7.108 4.061A1.125 1.125 0 0 1 3 16.811V8.69Z');
        path1.setAttribute('stroke', '#d4af37');
        path1.setAttribute('stroke-width', '1.5');
        path1.setAttribute('fill', 'none');
        path1.setAttribute('stroke-linecap', 'round');
        path1.setAttribute('stroke-linejoin', 'round');
        icon.appendChild(path1);
        
        const path2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path2.setAttribute('d', 'M12.75 8.689c0-.864.933-1.406 1.683-.977l7.108 4.061a1.125 1.125 0 0 1 0 1.954l-7.108 4.061a1.125 1.125 0 0 1-1.683-.977V8.69Z');
        path2.setAttribute('stroke', '#d4af37');
        path2.setAttribute('stroke-width', '1.5');
        path2.setAttribute('fill', 'none');
        path2.setAttribute('stroke-linecap', 'round');
        path2.setAttribute('stroke-linejoin', 'round');
        icon.appendChild(path2);
    } else {
        // Иконка ручного режима (рука с пальцами)
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M10.05 4.575a1.575 1.575 0 1 0-3.15 0v3m3.15-3v-1.5a1.575 1.575 0 0 1 3.15 0v1.5m-3.15 0 .075 5.925m3.075.75V4.575m0 0a1.575 1.575 0 0 1 3.15 0V15M6.9 7.575a1.575 1.575 0 1 0-3.15 0v8.175a6.75 6.75 0 0 0 6.75 6.75h2.018a5.25 5.25 0 0 0 3.712-1.538l1.732-1.732a5.25 5.25 0 0 0 1.538-3.712l.003-2.024a.668.668 0 0 1 .198-.471 1.575 1.575 0 1 0-2.228-2.228 3.818 3.818 0 0 0-1.12 2.687M6.9 7.575V12m6.27 4.318A4.49 4.49 0 0 1 16.35 15m.002 0h-.002');
        path.setAttribute('stroke', '#d4af37');
        path.setAttribute('stroke-width', '1.5');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        icon.appendChild(path);
    }
}

// Переключение режима фона
async function switchBackgroundMode() {
    const video = document.querySelector('.background-video');
    const image = document.querySelector('.background-image');
    const slideshow = document.querySelector('.background-slideshow');
    
    // Останавливаем слайд-шоу, если оно было запущено
    if (slideshowInterval) {
        clearInterval(slideshowInterval);
        slideshowInterval = null;
    }
    
    // Останавливаем все видео в слайд-шоу при переключении режима
    if (slideshow) {
        const slideshowVideos = slideshow.querySelectorAll('video');
        slideshowVideos.forEach(videoElement => {
            videoElement.pause();
            videoElement.currentTime = 0;
            videoElement.src = ''; // Очищаем источник, чтобы полностью остановить воспроизведение
        });
    }
    
    // Скрываем все фоны
    if (video) video.style.display = 'none';
    if (image) image.style.display = 'none';
    if (slideshow) {
        slideshow.classList.remove('active');
        slideshow.style.backgroundImage = '';
        // Останавливаем слайд-шоу при переключении режима
        stopAutoSlideshow();
    }
    
    // Скрываем дату фотографии
    const photoDateElement = document.getElementById('photoDate');
    if (photoDateElement) {
        photoDateElement.style.display = 'none';
    }
    
    // Переключаем режим
    switch (currentBackgroundMode) {
        case BACKGROUND_MODES.VIDEO:
            currentBackgroundMode = BACKGROUND_MODES.IMAGE;
            if (image) {
                image.style.display = 'block';
            }
            break;
            
        case BACKGROUND_MODES.IMAGE:
            // Показываем меню выбора папки
            showFolderSelector();
            break;
            
        case BACKGROUND_MODES.SLIDESHOW:
            currentBackgroundMode = BACKGROUND_MODES.VIDEO;
            if (video) {
                video.style.display = 'block';
                video.play().catch(() => {});
            }
            break;
    }
    
    // Обновляем стиль кнопки
    updateButtonStyle();
}

// Обновление даты фотографии
function updatePhotoDate() {
    const photoDateElement = document.getElementById('photoDate');
    if (!photoDateElement) return;
    
    if (currentBackgroundMode === BACKGROUND_MODES.SLIDESHOW && photosList.length > 0) {
        const currentPhoto = photosList[currentPhotoIndex];
        
        if (currentPhoto && currentPhoto.date) {
            // Форматируем дату в формат DD.MM.YYYY
            const dateParts = currentPhoto.date.split('-');
            if (dateParts.length === 3) {
                const formattedDate = `${dateParts[2]}.${dateParts[1]}.${dateParts[0]}`;
                photoDateElement.textContent = formattedDate;
                photoDateElement.style.display = 'block';
                
                // Добавляем имя файла в title для отображения при наведении
                if (currentPhoto.path) {
                    const fileName = currentPhoto.path.split('/').pop() || currentPhoto.path.split('\\').pop() || 'Неизвестный файл';
                    photoDateElement.title = fileName;
                } else {
                    photoDateElement.title = '';
                }
            } else {
                photoDateElement.style.display = 'none';
                photoDateElement.title = '';
            }
        } else {
            photoDateElement.style.display = 'none';
            photoDateElement.title = '';
        }
    } else {
        photoDateElement.style.display = 'none';
        photoDateElement.title = '';
    }
}

// Запуск слайд-шоу
async function startSlideshow() {
    const slideshow = document.querySelector('.background-slideshow');
    if (!slideshow || photosList.length === 0) return;
    
    // Проверяем формат данных
    if (typeof photosList[0] === 'string') {
        // Старый формат - преобразуем в новый
        photosList = photosList.map(path => ({ path, date: null }));
    }
    
    // Если дата null, перезагружаем данные
    if (photosList[0] && (photosList[0].date === null || photosList[0].date === undefined)) {
        await loadPhotos();
    }
    
    currentPhotoIndex = 0;
    slideshow.classList.add('active');
    
    // Показываем первый медиа файл
    showCurrentPhoto();
    
    // Проверяем, что есть медиа для отображения
    const firstMedia = photosList[currentPhotoIndex];
    if (!firstMedia || !firstMedia.path) {
        return;
    }
    
    // Обновляем дату первой фотографии
    updatePhotoDate();
    
    // Предзагружаем следующие фотографии
    preloadNextPhotos();
    
    // Сбрасываем режим на автоматический при запуске
    slideshowMode = 'auto';
    updateSlideshowControls();
    
    // Запускаем автоматическое переключение
    startAutoSlideshow();
}

// Запуск автоматического слайд-шоу
function startAutoSlideshow() {
    console.log('[TIMER] startAutoSlideshow() вызван');
    // Останавливаем предыдущий интервал, если он есть
    if (slideshowInterval) {
        console.log('[TIMER] Останавливаем предыдущий интервал');
        clearInterval(slideshowInterval);
        slideshowInterval = null;
    }
    
    // Переключаем фотографии с интервалом из настроек
    const interval = appConfig.photos.slideshowInterval || 5000;
    console.log('[TIMER] Запускаем новый интервал:', interval, 'мс');
    slideshowInterval = setInterval(() => {
        console.log('[TIMER] Интервал сработал! Вызываем nextPhoto()');
        nextPhoto();
    }, interval);
    
    // Предзагружаем следующие фотографии сразу после запуска
    preloadNextPhotos();
}

// Остановка автоматического слайд-шоу
function stopAutoSlideshow() {
    console.log('[TIMER] stopAutoSlideshow() вызван');
    if (slideshowInterval) {
        console.log('[TIMER] Останавливаем интервал');
        clearInterval(slideshowInterval);
        slideshowInterval = null;
    } else {
        console.log('[TIMER] Интервал уже был остановлен');
    }
}

// Переход к следующей фотографии
function nextPhoto() {
    if (photosList.length === 0) return;
    
    console.log('[SLIDESHOW] nextPhoto() вызван. Текущий индекс:', currentPhotoIndex);
    const oldIndex = currentPhotoIndex;
    currentPhotoIndex = (currentPhotoIndex + 1) % photosList.length;
    console.log('[SLIDESHOW] Новый индекс:', currentPhotoIndex, '(было:', oldIndex + ')');
    console.log('[SLIDESHOW] Таймер активен перед showCurrentPhoto:', slideshowInterval !== null);
    showCurrentPhoto();
}

// Переход к предыдущей фотографии
function prevPhoto() {
    if (photosList.length === 0) return;
    
    currentPhotoIndex = (currentPhotoIndex - 1 + photosList.length) % photosList.length;
    showCurrentPhoto();
}

// Показ текущей фотографии или видео
function showCurrentPhoto() {
    const slideshow = document.querySelector('.background-slideshow');
    if (!slideshow) return;
    
    const currentMedia = photosList[currentPhotoIndex];
    if (!currentMedia || !currentMedia.path) return;
    
    // Определяем тип медиа (по умолчанию image для обратной совместимости)
    const mediaType = currentMedia.type || (currentMedia.path.match(/\.(mp4|webm)$/i) ? 'video' : 'image');
    
    if (mediaType === 'video') {
        // Для видео создаем или используем существующий video элемент
        let videoElement = slideshow.querySelector('video');
        if (!videoElement) {
            videoElement = document.createElement('video');
            videoElement.className = 'slideshow-video';
            videoElement.autoplay = true;
            videoElement.muted = videoMutedState; // Используем сохраненное состояние звука
            videoElement.playsinline = true;
            videoElement.volume = 1.0; // Максимальная громкость
            videoElement.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                object-fit: cover;
                z-index: 1;
            `;
            slideshow.appendChild(videoElement);
        } else {
            // Если video элемент уже существует, применяем сохраненное состояние звука
            videoElement.muted = videoMutedState;
            videoElement.volume = 1.0;
        }
        
        // Определяем, нужно ли воспроизводить видео полностью
        const playVideoFullLength = appConfig.photos.playVideoFullLength || false;
        
        console.log('[VIDEO] Показ видео:', currentMedia.path);
        console.log('[VIDEO] playVideoFullLength:', playVideoFullLength);
        console.log('[VIDEO] slideshowMode:', slideshowMode);
        console.log('[VIDEO] Таймер активен:', slideshowInterval !== null);
        
        // Скрываем фоновое изображение
        slideshow.style.backgroundImage = 'none';
        
        // Останавливаем предыдущее видео перед загрузкой нового
        videoElement.pause();
        videoElement.currentTime = 0;
        
        // ВСЕГДА отключаем зацикливание видео
        videoElement.loop = false;
        
        // Устанавливаем источник видео
        videoElement.src = currentMedia.path;
        
        // Применяем сохраненное состояние звука ДО загрузки
        videoElement.muted = videoMutedState;
        videoElement.volume = 1.0;
        
        // Обработка ошибок загрузки видео
        videoElement.addEventListener('error', (e) => {
            console.error('[VIDEO] Ошибка загрузки видео:', currentMedia.path, e);
        });
        
        // Применяем сохраненное состояние звука после загрузки метаданных
        const applyMuteState = () => {
            videoElement.muted = videoMutedState;
            videoElement.volume = 1.0;
        };
        videoElement.addEventListener('loadedmetadata', applyMuteState, { once: true });
        videoElement.addEventListener('canplay', applyMuteState, { once: true });
        
        // Если нужно воспроизводить видео полностью, останавливаем автоматический интервал ДО загрузки
        if (playVideoFullLength && slideshowMode === 'auto') {
            console.log('[VIDEO] Останавливаем таймер (playVideoFullLength = true)');
            stopAutoSlideshow();
            console.log('[VIDEO] Таймер после остановки:', slideshowInterval !== null);
        } else if (!playVideoFullLength && slideshowMode === 'auto') {
            // Если видео должно показываться ограниченное время, запускаем автоматическое слайд-шоу
            console.log('[VIDEO] Запускаем таймер (playVideoFullLength = false)');
            startAutoSlideshow();
        }
        
        videoElement.load();
        
        // Функция для добавления обработчика ended
        const addEndedHandler = () => {
            console.log('[VIDEO] Добавляем обработчик ended');
            // Убеждаемся, что loop = false
            videoElement.loop = false;
            // Убеждаемся, что таймер остановлен для полного воспроизведения
            if (playVideoFullLength && slideshowMode === 'auto') {
                console.log('[VIDEO] Проверка: останавливаем таймер в addEndedHandler');
                stopAutoSlideshow();
                console.log('[VIDEO] Таймер после остановки в addEndedHandler:', slideshowInterval !== null);
            }
            // Добавляем обработчик ended для переключения после окончания видео
            const onVideoEnded = () => {
                console.log('[VIDEO] Событие ended сработало! Переключаем на следующее фото');
                // Скрываем индикатор прогресса
                hideVideoProgress();
                // Переключаемся на следующий элемент
                nextPhoto();
            };
            // Добавляем обработчик ended (once: true гарантирует, что он сработает только один раз)
            videoElement.addEventListener('ended', onVideoEnded, { once: true });
            console.log('[VIDEO] Обработчик ended добавлен');
        };
        
        // Пытаемся воспроизвести
        // Убеждаемся, что состояние звука применено перед воспроизведением
        videoElement.muted = videoMutedState;
        videoElement.volume = 1.0;
        videoElement.loop = false; // Убеждаемся, что loop = false
        
        // Настройка индикатора прогресса
        setupVideoProgress(videoElement);
        
        const playPromise = videoElement.play();
        if (playPromise !== undefined) {
            playPromise.then(() => {
                console.log('[VIDEO] Воспроизведение началось успешно');
                // Воспроизведение началось успешно
                // Убеждаемся, что состояние звука соответствует сохраненному
                videoElement.muted = videoMutedState;
                videoElement.volume = 1.0;
                videoElement.loop = false; // Убеждаемся, что loop = false
                console.log('[VIDEO] loop =', videoElement.loop);
                updateMuteIcon();
                updateVideoPlayPauseIcon(true); // Обновляем иконку воспроизведения/паузы
                
                // Показываем индикатор прогресса
                showVideoProgress();
                
                // Если нужно воспроизводить видео полностью, убеждаемся, что таймер остановлен
                if (playVideoFullLength && slideshowMode === 'auto') {
                    console.log('[VIDEO] Проверка: останавливаем таймер после play()');
                    stopAutoSlideshow();
                    console.log('[VIDEO] Таймер после остановки после play():', slideshowInterval !== null);
                }
                
                // Добавляем обработчик ended после успешного начала воспроизведения
                addEndedHandler();
            }).catch(() => {
                // Автовоспроизведение заблокировано
                // Если звук был включен, пробуем без звука (браузер блокирует автовоспроизведение со звуком)
                if (!videoMutedState) {
                    const originalMutedState = videoMutedState;
                    videoElement.muted = true;
                    videoElement.play().then(() => {
                        // Временно без звука из-за политики браузера
                        videoElement.loop = false; // Убеждаемся, что loop = false
                        updateMuteIcon();
                        
                        // Показываем индикатор прогресса
                        showVideoProgress();
                        
                        // Если нужно воспроизводить видео полностью, убеждаемся, что таймер остановлен
                        if (playVideoFullLength && slideshowMode === 'auto') {
                            stopAutoSlideshow();
                        }
                        
                        // Добавляем обработчик ended после успешного начала воспроизведения
                        addEndedHandler();
                        
                        // После первого взаимодействия пользователя вернем сохраненное состояние
                        const restoreSound = () => {
                            videoElement.muted = originalMutedState;
                            videoElement.volume = 1.0;
                            videoMutedState = originalMutedState;
                            updateMuteIcon();
                            document.removeEventListener('click', restoreSound);
                            document.removeEventListener('touchstart', restoreSound);
                        };
                        document.addEventListener('click', restoreSound, { once: true });
                        document.addEventListener('touchstart', restoreSound, { once: true });
                    }).catch(() => {});
                } else {
                    // Звук уже был выключен, просто воспроизводим
                    // Убеждаемся, что состояние звука применено
                    videoElement.muted = videoMutedState;
                    videoElement.volume = 1.0;
                    videoElement.play().then(() => {
                        // Убеждаемся, что состояние звука сохранено после воспроизведения
                        videoElement.muted = videoMutedState;
                        videoElement.volume = 1.0;
                        videoElement.loop = false; // Убеждаемся, что loop = false
                        updateMuteIcon();
                        updateVideoPlayPauseIcon(true); // Обновляем иконку воспроизведения/паузы
                        
                        // Показываем индикатор прогресса
                        showVideoProgress();
                        
                        // Если нужно воспроизводить видео полностью, убеждаемся, что таймер остановлен
                        if (playVideoFullLength && slideshowMode === 'auto') {
                            stopAutoSlideshow();
                        }
                        
                        // Добавляем обработчик ended после успешного начала воспроизведения
                        addEndedHandler();
                    }).catch(() => {});
                }
            });
        }
        
        // Скрываем предыдущее видео, если оно было, и останавливаем его
        const allVideos = slideshow.querySelectorAll('video');
        allVideos.forEach(vid => {
            if (vid !== videoElement) {
                vid.style.display = 'none';
                vid.pause();
                vid.currentTime = 0;
            } else {
                vid.style.display = 'block';
            }
        });
    } else {
        // Для изображений используем background-image
        const allVideos = slideshow.querySelectorAll('video');
        allVideos.forEach(vid => {
            vid.style.display = 'none';
            vid.pause();
        });
        
        // Скрываем индикатор прогресса для изображений
        hideVideoProgress();
        
        // Для изображений запускаем автоматическое слайд-шоу (если оно в автоматическом режиме)
        if (slideshowMode === 'auto') {
            startAutoSlideshow();
        }
        
        // Для CSS url() нужно правильно экранировать путь
        // Путь уже закодирован на сервере через encodeURIComponent
        // Для CSS url() используем двойные кавычки и экранируем их в пути, если есть
        let safePath = currentMedia.path.replace(/"/g, '\\"');
        // Добавляем timestamp для предотвращения кэширования
        const timestamp = new Date().getTime();
        const separator = safePath.includes('?') ? '&' : '?';
        slideshow.style.backgroundImage = `url("${safePath}${separator}_t=${timestamp}")`;
        
        // Проверяем загрузку изображения
        const img = new Image();
        img.onerror = (e) => {
            console.error('Ошибка загрузки изображения:', currentMedia.path, e);
            // Пробуем загрузить через fetch для диагностики
            fetch(currentMedia.path)
                .then(response => {
                    if (!response.ok) {
                        console.error(`HTTP ошибка ${response.status} для ${currentMedia.path}`);
                    }
                })
                .catch(err => {
                    console.error('Ошибка fetch для изображения:', err);
                });
        };
        img.onload = () => {
            // Изображение загружено успешно
        };
        img.src = currentMedia.path;
    }
    
    updatePhotoDate();
    
    // Обновляем состояние кнопок (включая кнопку Mute)
    // Используем небольшую задержку для видео, чтобы элемент успел создаться
    if (mediaType === 'video') {
        setTimeout(() => {
            updateSlideshowButtonsState();
        }, 100);
    } else {
        updateSlideshowButtonsState();
    }
    
    // Предзагрузка следующих медиа
    preloadNextPhotos();
}

// Предзагрузка следующих фотографий для ускорения переключения
function preloadNextPhotos() {
    if (photosList.length === 0) return;
    
    // Очищаем старые предзагруженные изображения
    preloadImages.forEach(img => {
        if (img.parentNode) {
            img.parentNode.removeChild(img);
        }
    });
    preloadImages = [];
    
    // Предзагружаем следующие 2 медиа файла
    for (let i = 1; i <= 2; i++) {
        const nextIndex = (currentPhotoIndex + i) % photosList.length;
        const nextMedia = photosList[nextIndex];
        
        if (nextMedia && nextMedia.path) {
            const mediaType = nextMedia.type || (nextMedia.path.match(/\.(mp4|webm)$/i) ? 'video' : 'image');
            
            if (mediaType === 'video') {
                // Предзагрузка видео
                const video = document.createElement('video');
                video.src = nextMedia.path;
                video.preload = 'auto';
                video.muted = false; // Включаем звук для предзагрузки
                video.volume = 1.0;
                video.style.display = 'none';
                video.style.position = 'absolute';
                video.style.width = '1px';
                video.style.height = '1px';
                video.style.opacity = '0';
                video.style.pointerEvents = 'none';
                document.body.appendChild(video);
                preloadImages.push(video);
            } else {
                // Предзагрузка изображений
                const img = new Image();
                img.src = nextMedia.path;
                img.style.display = 'none';
                img.style.position = 'absolute';
                img.style.width = '1px';
                img.style.height = '1px';
                img.style.opacity = '0';
                img.style.pointerEvents = 'none';
                document.body.appendChild(img);
                preloadImages.push(img);
            }
        }
    }
}

// Показ меню выбора папки
async function showFolderSelector() {
    const modal = document.getElementById('folderSelectorModal');
    const folderList = document.getElementById('folderList');
    const closeBtn = document.getElementById('folderSelectorClose');
    
    if (!modal || !folderList) return;
    
    // Загружаем список папок
    const folders = await loadFolders();
    
    if (folders.length === 0) {
        // Если папок нет, возвращаемся к видео
        currentBackgroundMode = BACKGROUND_MODES.VIDEO;
        updateButtonStyle();
        return;
    }
    
    // Очищаем список
    folderList.innerHTML = '';
    
    // Добавляем пункты меню
    folders.forEach(folder => {
        const folderItem = document.createElement('div');
        folderItem.className = 'folder-item';
        folderItem.textContent = folder;
        folderItem.addEventListener('click', async () => {
            // Загружаем фотографии из выбранной папки
            const hasPhotos = await loadPhotos(folder);
            if (hasPhotos) {
                currentBackgroundMode = BACKGROUND_MODES.SLIDESHOW;
                updateButtonStyle();
                modal.style.display = 'none';
                startSlideshow();
            } else {
                // Если фотографий нет, возвращаемся к видео
                currentBackgroundMode = BACKGROUND_MODES.VIDEO;
                updateButtonStyle();
                modal.style.display = 'none';
            }
        });
        folderList.appendChild(folderItem);
    });
    
    // Обработчик закрытия
    if (closeBtn) {
        closeBtn.onclick = () => {
            modal.style.display = 'none';
            // Возвращаемся к режиму изображения
            currentBackgroundMode = BACKGROUND_MODES.IMAGE;
            updateButtonStyle();
        };
    }
    
    // Закрытие при клике вне модального окна
    modal.onclick = (e) => {
        if (e.target === modal) {
            modal.style.display = 'none';
            currentBackgroundMode = BACKGROUND_MODES.IMAGE;
            updateButtonStyle();
        }
    };
    
    // Показываем модальное окно
    modal.style.display = 'flex';
}

// Показ контекстного меню кнопки переключения фона
function showBackgroundToggleContextMenu(e) {
    const menu = document.getElementById('backgroundToggleContextMenu');
    if (!menu) return;
    
    e.preventDefault(); // Предотвращаем стандартное контекстное меню браузера
    
    // Показываем/скрываем пункт "Выбрать папку" в зависимости от режима
    const selectFolderItem = document.getElementById('contextMenuSelectFolder');
    if (selectFolderItem) {
        if (currentBackgroundMode === BACKGROUND_MODES.SLIDESHOW) {
            selectFolderItem.style.display = 'block';
        } else {
            selectFolderItem.style.display = 'none';
        }
    }
    
    // Получаем позицию кнопки для более точного позиционирования
    const btn = document.getElementById('backgroundToggleBtn');
    let baseX = e.clientX;
    let baseY = e.clientY;
    
    if (btn) {
        const btnRect = btn.getBoundingClientRect();
        // Позиционируем меню слева и выше кнопки
        baseX = btnRect.left;
        baseY = btnRect.top;
    }
    
    // Временно показываем меню для получения его размеров
    menu.style.display = 'block';
    menu.style.visibility = 'hidden';
    
    const menuRect = menu.getBoundingClientRect();
    const menuWidth = menuRect.width;
    const menuHeight = menuRect.height;
    
    // Вычисляем позицию с учетом границ экрана
    let left = baseX;
    let top = baseY;
    
    // Пытаемся разместить меню слева от кнопки
    if (left - menuWidth >= 10) {
        left = left - menuWidth - 5; // Небольшой отступ от кнопки
    } else {
        // Если не помещается слева, размещаем справа
        left = baseX + (btn ? btn.getBoundingClientRect().width : 0) + 5;
    }
    
    // Проверяем правую границу
    if (left + menuWidth > window.innerWidth - 10) {
        left = window.innerWidth - menuWidth - 10;
    }
    
    // Пытаемся разместить меню выше кнопки
    if (top - menuHeight >= 10) {
        top = top - menuHeight;
    } else {
        // Если не помещается сверху, размещаем снизу
        top = baseY + (btn ? btn.getBoundingClientRect().height : 0) + 5;
    }
    
    // Проверяем нижнюю границу
    if (top + menuHeight > window.innerHeight - 10) {
        top = window.innerHeight - menuHeight - 10;
    }
    
    // Проверяем левую границу
    if (left < 10) {
        left = 10;
    }
    
    // Проверяем верхнюю границу
    if (top < 10) {
        top = 10;
    }
    
    // Устанавливаем позицию
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menu.style.visibility = 'visible';
    
    // Закрываем меню при клике вне его
    const closeMenu = (event) => {
        if (!menu.contains(event.target) && event.target !== e.target) {
            menu.style.display = 'none';
            document.removeEventListener('click', closeMenu);
        }
    };
    
    // Закрываем меню при клике на пункт меню
    if (selectFolderItem) {
        selectFolderItem.onclick = () => {
            menu.style.display = 'none';
            document.removeEventListener('click', closeMenu);
            showFolderSelector();
        };
    }
    
    const settingsItem = document.getElementById('contextMenuSettings');
    if (settingsItem) {
        settingsItem.onclick = async () => {
            menu.style.display = 'none';
            document.removeEventListener('click', closeMenu);
            await showSettingsModal();
        };
    }
    
    const restartItem = document.getElementById('contextMenuRestart');
    if (restartItem) {
        restartItem.onclick = () => {
            menu.style.display = 'none';
            document.removeEventListener('click', closeMenu);
            // Перезагружаем страницу
            location.reload();
        };
    }
    
    // Добавляем обработчик закрытия при клике вне меню
    setTimeout(() => {
        document.addEventListener('click', closeMenu);
    }, 0);
}

// Настройка кнопки переключения фона
function setupBackgroundToggle() {
    const btn = document.getElementById('backgroundToggleBtn');
    if (btn) {
        btn.addEventListener('click', switchBackgroundMode);
        
        // Обработчик правой кнопки мыши для открытия контекстного меню
        btn.addEventListener('contextmenu', showBackgroundToggleContextMenu);
        
        // Устанавливаем начальный стиль кнопки
        updateButtonStyle();
    }
}

// Настройка кнопки скрытия/показа часов
function setupClockToggle() {
    const btn = document.getElementById('toggleClockVisibilityBtn');
    const clock = document.querySelector('.clock');
    
    if (btn && clock) {
        // Обновляем title кнопки в зависимости от текущего состояния
        const updateButtonTitle = () => {
            const isVisible = clock.style.display !== 'none' && 
                             window.getComputedStyle(clock).display !== 'none';
            btn.title = isVisible ? 'Скрыть часы' : 'Показать часы';
        };
        
        // Устанавливаем начальный title
        updateButtonTitle();
        
        btn.addEventListener('click', () => {
            const isCurrentlyVisible = clock.style.display !== 'none' && 
                                       window.getComputedStyle(clock).display !== 'none';
            
            if (isCurrentlyVisible) {
                clock.style.display = 'none';
            } else {
                clock.style.display = 'block';
            }
            
            updateButtonTitle();
        });
    }
}

// Проверка и настройка фона (начальная настройка)
function setupBackground() {
    const video = document.querySelector('.background-video');
    const image = document.querySelector('.background-image');
    
    if (video && image) {
        // Если видео не загрузилось, показываем изображение
        video.addEventListener('error', () => {
            if (currentBackgroundMode === BACKGROUND_MODES.VIDEO) {
                video.style.display = 'none';
                image.style.display = 'block';
                currentBackgroundMode = BACKGROUND_MODES.IMAGE;
            }
        });
        
        // Если видео успешно загрузилось, скрываем изображение
        video.addEventListener('loadeddata', () => {
            if (currentBackgroundMode === BACKGROUND_MODES.VIDEO) {
                image.style.display = 'none';
            }
        });
        
        // Если видео не может воспроизвестись, показываем изображение
        video.addEventListener('canplay', () => {
            if (currentBackgroundMode === BACKGROUND_MODES.VIDEO) {
                image.style.display = 'none';
            }
        });
        
        // Проверяем через небольшую задержку, загрузилось ли видео
        setTimeout(() => {
            if (currentBackgroundMode === BACKGROUND_MODES.VIDEO && 
                (video.readyState === 0 || video.networkState === 3)) {
                // Видео не загрузилось
                video.style.display = 'none';
                image.style.display = 'block';
                currentBackgroundMode = BACKGROUND_MODES.IMAGE;
            }
        }, 2000);
    } else if (image && !video) {
        // Если видео вообще нет, показываем изображение
        image.style.display = 'block';
        currentBackgroundMode = BACKGROUND_MODES.IMAGE;
    }
}

// Римские цифры для часов
const romanNumerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

// Минутные засечки и цифры теперь в изображении, функция не нужна
function createClockMarks() {
    // Изображение kuranti.png содержит все элементы циферблата
    // Функция оставлена для совместимости, но ничего не делает
}

// Инициализация
async function init() {
    // Загрузка настроек
    await loadConfig();
    
    // Создание засечек на циферблате
    createClockMarks();
    
    // Настройка фона
    setupBackground();
    
    // Настройка кнопки переключения фона
    setupBackgroundToggle();
    
    // Настройка кнопки скрытия/показа часов
    setupClockToggle();
    
    // Настройка модального окна настроек
    setupSettingsModal();
    
    // Настройка кнопок управления слайд-шоу
    setupSlideshowControls();
    
    // Синхронизация времени при загрузке
    await syncTime();
    
    // Обновление часов каждые 100ms для плавности
    updateClock();
    setInterval(updateClock, 100);
    
    // Повторная синхронизация каждые 5 минут
    setInterval(syncTime, 5 * 60 * 1000);
}

// Обработка кликов для минимизации/восстановления аналоговых часов
function setupClockMinimize() {
    const clock = document.querySelector('.clock');
    const timeDisplay = document.querySelector('.time-display');
    const cornerThreshold = 0.2; // 20% от края считается углом
    
    document.body.addEventListener('click', (e) => {
        // Игнорируем клики по самим часам
        if (e.target.closest('.clock') || e.target.closest('.time-display')) {
            return;
        }
        
        // Игнорируем клики по кнопкам и другим интерактивным элементам
        // Проверяем как саму кнопку, так и SVG элементы внутри неё
        const target = e.target;
        const isButton = target.tagName === 'BUTTON' || target.closest('button');
        const isSVGInButton = target.tagName === 'svg' || target.tagName === 'path' || target.tagName === 'rect' || target.tagName === 'line' || target.tagName === 'circle';
        const isInButton = isSVGInButton && target.closest('button');
        
        if (isButton || isInButton ||
            e.target.closest('.background-toggle-btn') || 
            e.target.closest('.clock-toggle-btn') ||
            e.target.closest('.slideshow-controls') ||
            e.target.closest('.slideshow-control-btn') ||
            e.target.closest('#slideshowMuteBtn') || // Исключаем кнопку Mute
            e.target.closest('#muteIcon') || // Исключаем иконку внутри кнопки Mute
            e.target.closest('#slideshowPrevBtn') ||
            e.target.closest('#slideshowNextBtn') ||
                    e.target.closest('#slideshowHandAutoBtn') ||
            e.target.closest('.folder-selector-modal') ||
            e.target.closest('.folder-selector-content') ||
            e.target.closest('.folder-item') ||
            e.target.closest('.folder-selector-close') ||
            e.target.closest('.copyright') ||
            e.target.closest('.photo-date') ||
            e.target.closest('.video-progress-bar') || // Исключаем полосу прогресса видео
            e.target.closest('.video-progress-track') || // Исключаем трек прогресса видео
            e.target.closest('.video-progress-fill') || // Исключаем заполнение прогресса видео
            e.target.closest('.context-menu') || // Исключаем контекстное меню
            e.target.closest('.context-menu-item') || // Исключаем пункты контекстного меню
            e.target.closest('.settings-modal') || // Исключаем модальное окно настроек
            e.target.closest('.settings-modal-content')) { // Исключаем содержимое модального окна настроек
            return;
        }
        
        const x = e.clientX / window.innerWidth;
        const y = e.clientY / window.innerHeight;
        
        // Определяем, клик в углу или в центре
        const isTop = y < cornerThreshold;
        const isBottom = y > (1 - cornerThreshold);
        const isLeft = x < cornerThreshold;
        const isRight = x > (1 - cornerThreshold);
        
        const isCorner = (isTop || isBottom) && (isLeft || isRight);
        const isCenter = !isCorner;
        
        if (isCorner) {
            // Минимизируем аналоговые часы в угол
            clock.classList.add('minimized');
            timeDisplay.classList.add('moved-down');
            
            // Определяем конкретный угол
            clock.classList.remove('top-left', 'top-right', 'bottom-left', 'bottom-right');
            
            if (isTop && isLeft) {
                clock.classList.add('top-left');
            } else if (isTop && isRight) {
                clock.classList.add('top-right');
            } else if (isBottom && isLeft) {
                clock.classList.add('bottom-left');
            } else if (isBottom && isRight) {
                clock.classList.add('bottom-right');
            }
        } else if (isCenter) {
            // Восстанавливаем аналоговые часы в центр
            clock.classList.remove('minimized', 'top-left', 'top-right', 'bottom-left', 'bottom-right');
            timeDisplay.classList.remove('moved-down');
        }
    });
}

// Показ модального окна настроек
async function showSettingsModal() {
    const modal = document.getElementById('settingsModal');
    if (!modal) {
        console.error('Модальное окно настроек не найдено');
        return;
    }
    
    try {
        // Загружаем полные настройки
        const response = await fetch('/api/config/full');
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const config = await response.json();
        
        console.log('Загруженная конфигурация:', config);
        
        // Показываем модальное окно сначала (чтобы элементы были доступны)
        modal.style.display = 'flex';
        
        // Небольшая задержка для гарантии, что элементы отрендерены
        await new Promise(resolve => setTimeout(resolve, 10));
        
        // Заполняем форму
        const photosBasePathEl = document.getElementById('photosBasePath');
        if (photosBasePathEl) {
            photosBasePathEl.value = config.photos?.basePath || 'public/photos';
        } else {
            console.error('Элемент photosBasePath не найден');
        }
        
        // Конвертируем миллисекунды в секунды для отображения
        const intervalMs = config.photos?.slideshowInterval || 5000;
        const slideshowIntervalEl = document.getElementById('slideshowInterval');
        if (slideshowIntervalEl) {
            slideshowIntervalEl.value = Math.round(intervalMs / 1000);
        } else {
            console.error('Элемент slideshowInterval не найден');
        }
        
        const playVideoFullLengthEl = document.getElementById('playVideoFullLength');
        if (playVideoFullLengthEl) {
            playVideoFullLengthEl.checked = config.photos?.playVideoFullLength || false;
        } else {
            console.error('Элемент playVideoFullLength не найден');
        }
        
        // Загружаем списки видео и изображений
        const [videosResponse, imagesResponse] = await Promise.all([
            fetch('/api/background/videos'),
            fetch('/api/background/images')
        ]);
        
        const videoFiles = await videosResponse.json();
        const imageFiles = await imagesResponse.json();
        
        // Заполняем select для видео
        const backgroundVideoEl = document.getElementById('settingsBackgroundVideo');
        if (backgroundVideoEl) {
            // Очищаем существующие опции (кроме первой)
            backgroundVideoEl.innerHTML = '<option value="">-- Выберите видео --</option>';
            
            // Добавляем опции из списка файлов
            videoFiles.forEach(file => {
                const option = document.createElement('option');
                option.value = file;
                option.textContent = file;
                backgroundVideoEl.appendChild(option);
            });
            
            // Устанавливаем текущее значение
            const videoValue = config.background?.video || '';
            backgroundVideoEl.value = videoValue;
        } else {
            console.error('Элемент settingsBackgroundVideo не найден');
        }
        
        // Заполняем select для изображений
        const backgroundImageEl = document.getElementById('settingsBackgroundImage');
        if (backgroundImageEl) {
            // Очищаем существующие опции (кроме первой)
            backgroundImageEl.innerHTML = '<option value="">-- Выберите изображение --</option>';
            
            // Добавляем опции из списка файлов
            imageFiles.forEach(file => {
                const option = document.createElement('option');
                option.value = file;
                option.textContent = file;
                backgroundImageEl.appendChild(option);
            });
            
            // Устанавливаем текущее значение
            const imageValue = config.background?.image || '';
            backgroundImageEl.value = imageValue;
        } else {
            console.error('Элемент settingsBackgroundImage не найден');
        }
        
        const showAnalogClockEl = document.getElementById('showAnalogClock');
        if (showAnalogClockEl) {
            showAnalogClockEl.checked = config.clock?.showAnalogClock !== false;
        } else {
            console.error('Элемент showAnalogClock не найден');
        }
        
        const showDigitalClockEl = document.getElementById('showDigitalClock');
        if (showDigitalClockEl) {
            showDigitalClockEl.checked = config.clock?.showDigitalClock !== false;
        } else {
            console.error('Элемент showDigitalClock не найден');
        }
        
        const backgroundSnowEl = document.getElementById('backgroundSnow');
        if (backgroundSnowEl) {
            backgroundSnowEl.checked = config.background?.snow || false;
        } else {
            console.error('Элемент backgroundSnow не найден');
        }
    } catch (error) {
        console.error('Ошибка при загрузке настроек:', error);
        alert('Ошибка при загрузке настроек: ' + error.message);
    }
}

// Закрытие модального окна настроек
function closeSettingsModal() {
    const modal = document.getElementById('settingsModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Сохранение настроек
async function saveSettings(event) {
    event.preventDefault();
    
    try {
        // Получаем текущую конфигурацию для сохранения порта
        const currentConfigResponse = await fetch('/api/config/full');
        const currentConfig = await currentConfigResponse.json();
        
        const formData = {
            server: {
                port: currentConfig.server?.port || 3000 // Сохраняем текущий порт без изменений
            },
            photos: {
                basePath: document.getElementById('photosBasePath').value,
                // Конвертируем секунды в миллисекунды для сохранения
                slideshowInterval: parseInt(document.getElementById('slideshowInterval').value) * 1000,
                playVideoFullLength: document.getElementById('playVideoFullLength').checked
            },
            background: {
                video: document.getElementById('settingsBackgroundVideo').value,
                image: document.getElementById('settingsBackgroundImage').value,
                snow: document.getElementById('backgroundSnow').checked
            },
            clock: {
                showAnalogClock: document.getElementById('showAnalogClock').checked,
                showDigitalClock: document.getElementById('showDigitalClock').checked
            }
        };
        
        const response = await fetch('/api/config', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        const result = await response.json();
        
        if (response.ok) {
            //alert('Настройки сохранены.');
            closeSettingsModal();
            // Перезагружаем конфигурацию клиента
            await loadConfig();
            applyConfig();
        } else {
            alert('Ошибка при сохранении настроек: ' + (result.error || 'Неизвестная ошибка'));
        }
    } catch (error) {
        console.error('Ошибка при сохранении настроек:', error);
        alert('Ошибка при сохранении настроек');
    }
}

// Настройка модального окна настроек
function setupSettingsModal() {
    const modal = document.getElementById('settingsModal');
    const form = document.getElementById('settingsForm');
    const cancelBtn = document.getElementById('settingsCancelBtn');
    
    if (form) {
        form.addEventListener('submit', saveSettings);
    }
    
    if (cancelBtn) {
        cancelBtn.addEventListener('click', closeSettingsModal);
    }
    
    // Закрытие при клике вне модального окна
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeSettingsModal();
            }
        });
    }
}

// Настройка кнопок управления слайд-шоу
function setupSlideshowControls() {
    const prevBtn = document.getElementById('slideshowPrevBtn');
    const nextBtn = document.getElementById('slideshowNextBtn');
    const playPauseBtn = document.getElementById('slideshowHandAutoBtn');
    const muteBtn = document.getElementById('slideshowMuteBtn');
    
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            if (slideshowMode === 'manual') {
                prevPhoto();
            }
        });
    }
    
    if (nextBtn) {
        nextBtn.addEventListener('click', () => {
            if (slideshowMode === 'manual') {
                nextPhoto();
            }
        });
    }
    
    if (playPauseBtn) {
        playPauseBtn.addEventListener('click', () => {
            if (slideshowMode === 'auto') {
                // Переключаемся в ручной режим
                slideshowMode = 'manual';
                stopAutoSlideshow();
            } else {
                // Переключаемся в автоматический режим
                slideshowMode = 'auto';
                startAutoSlideshow();
            }
            updateSlideshowButtonsState();
        });
    }
    
    if (muteBtn) {
        muteBtn.addEventListener('click', () => {
            const slideshow = document.querySelector('.background-slideshow');
            const videoElement = slideshow ? slideshow.querySelector('video') : null;
            
            if (videoElement) {
                // Переключаем состояние звука
                videoElement.muted = !videoElement.muted;
                // Сохраняем состояние для следующих видео
                videoMutedState = videoElement.muted;
                updateMuteIcon();
            }
        });
    }
    
    // Обработчик для кнопки управления воспроизведением видео
    const videoPlayPauseBtn = document.getElementById('slideshowVideoPlayPauseBtn');
    if (videoPlayPauseBtn) {
        videoPlayPauseBtn.addEventListener('click', () => {
            const slideshow = document.querySelector('.background-slideshow');
            const videoElement = slideshow ? slideshow.querySelector('video') : null;
            
            if (videoElement) {
                if (videoElement.paused) {
                    // Видео на паузе - возобновляем воспроизведение
                    videoElement.play().then(() => {
                        updateVideoPlayPauseIcon(true);
                    }).catch(err => {
                        console.error('Ошибка воспроизведения видео:', err);
                    });
                } else {
                    // Видео воспроизводится - ставим на паузу
                    videoElement.pause();
                    updateVideoPlayPauseIcon(false);
                }
            }
        });
    }
}

// Запуск при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    init();
    setupClockMinimize();
});

// Обработка видимости страницы для синхронизации при возврате
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        syncTime();
    }
});

