const express = require('express');
const path = require('path');
const fs = require('fs');

// Загрузка конфигурации
let config = {};
try {
    const configFile = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
    config = JSON.parse(configFile);
} catch (error) {
    console.error('Ошибка при загрузке config.json, используются значения по умолчанию');
    config = {
        server: { port: 3000 },
        photos: { basePath: 'public/photos', slideshowInterval: 5000 },
        background: { video: 'red-square-video.mp4', image: 'red-square.jpg', snow: false },
        clock: { showAnalogClock: true, showDigitalClock: true, dial: 'kuranti.png' }
    };
}

const app = express();
const PORT = process.env.PORT || config.server.port || 3000;

// Middleware для парсинга JSON
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API для получения точного времени
app.get('/api/time', (req, res) => {
    const now = new Date();
    res.json({
        timestamp: now.getTime(),
        utc: now.toISOString(),
        moscow: new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Moscow' })).toISOString()
    });
});

// API для получения настроек клиента
app.get('/api/config', (req, res) => {
    res.json({
        photos: {
            slideshowInterval: config.photos.slideshowInterval || 5000,
            playVideoFullLength: config.photos.playVideoFullLength !== undefined ? config.photos.playVideoFullLength : false
        },
        background: {
            video: config.background.video || 'red-square-video.mp4',
            image: config.background.image || 'red-square.jpg',
            snow: config.background.snow || false
        },
        clock: {
            showAnalogClock: config.clock.showAnalogClock !== false,
            showDigitalClock: config.clock.showDigitalClock !== false,
            dial: config.clock.dial || 'kuranti.png'
        }
    });
});

// API для получения полных настроек (для редактирования)
app.get('/api/config/full', (req, res) => {
    res.json(config);
});

// API для получения списка видео из папки public
app.get('/api/background/videos', (req, res) => {
    try {
        const publicDir = path.join(__dirname, 'public');
        if (!fs.existsSync(publicDir)) {
            return res.json([]);
        }
        
        const files = fs.readdirSync(publicDir, { encoding: 'utf8' });
        const videoFiles = files
            .filter(file => {
                const ext = path.extname(file).toLowerCase();
                return ['.mp4', '.webm', '.mov', '.avi'].includes(ext);
            })
            .map(file => file);
        
        res.json(videoFiles);
    } catch (error) {
        console.error('Ошибка при чтении видео файлов:', error);
        res.json([]);
    }
});

// API для получения списка изображений из папки public
app.get('/api/background/images', (req, res) => {
    try {
        const publicDir = path.join(__dirname, 'public');
        if (!fs.existsSync(publicDir)) {
            return res.json([]);
        }
        
        // Получаем имя файла циферблата из конфигурации для исключения из списка
        const dialFile = config.clock?.dial || 'kuranti.png';
        
        const files = fs.readdirSync(publicDir, { encoding: 'utf8' });
        const imageFiles = files
            .filter(file => {
                const ext = path.extname(file).toLowerCase();
                // Исключаем файл циферблата из списка
                return ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'].includes(ext) && file !== dialFile;
            })
            .map(file => file);
        
        res.json(imageFiles);
    } catch (error) {
        console.error('Ошибка при чтении изображений:', error);
        res.json([]);
    }
});

// API для сохранения настроек
app.post('/api/config', (req, res) => {
    try {
        const newConfig = req.body;
        
        // Валидация настроек
        if (!newConfig.server || !newConfig.photos || !newConfig.background || !newConfig.clock) {
            return res.status(400).json({ error: 'Неполная конфигурация' });
        }
        
        // Сохраняем конфигурацию в файл
        const configPath = path.join(__dirname, 'config.json');
        fs.writeFileSync(configPath, JSON.stringify(newConfig, null, 2), 'utf8');
        
        // Обновляем загруженную конфигурацию
        config = newConfig;
        
        res.json({ success: true, message: 'Настройки сохранены' });
    } catch (error) {
        console.error('Ошибка при сохранении настроек:', error);
        res.status(500).json({ error: 'Ошибка при сохранении настроек' });
    }
});

// Статические файлы с кэшированием (должны быть после API endpoints)
app.use(express.static(path.join(__dirname, 'public'), {
    maxAge: '1d', // Кэшировать на 1 день
    etag: true,
    lastModified: true
}));

// Главная страница
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Вспомогательная функция для определения пути к папке с фотографиями
function getPhotosDir(subfolder = '') {
    const basePath = config.photos.basePath || 'public/photos';
    
    // Если путь начинается с "/", это абсолютный путь
    if (basePath.startsWith('/')) {
        return subfolder ? path.join(basePath, subfolder) : basePath;
    } else {
        // Относительный путь от __dirname/public
        const relativePath = basePath.replace(/^public\//, '');
        const fullPath = path.join(__dirname, 'public', relativePath);
        return subfolder ? path.join(fullPath, subfolder) : fullPath;
    }
}

// Вспомогательная функция для формирования URL пути к файлу
function getPhotoUrlPath(folderName, fileName) {
    const basePath = config.photos.basePath || 'public/photos';
    
    // Всегда используем специальный endpoint для правильной обработки специальных символов
    // Это гарантирует корректную работу с файлами, содержащими эмодзи, апострофы и другие спецсимволы
    return `/api/photos/file/${encodeURIComponent(folderName)}/${encodeURIComponent(fileName)}`;
}

// API для получения файла (работает для абсолютных и относительных путей)
app.get('/api/photos/file/:folder/:file', (req, res) => {
    try {
        // Декодируем параметры URL (может содержать эмодзи и специальные символы)
        let folderName, fileName;
        try {
            folderName = decodeURIComponent(req.params.folder);
            fileName = decodeURIComponent(req.params.file);
        } catch (decodeError) {
            // Если декодирование не удалось, пробуем использовать как есть
            console.warn('Ошибка декодирования URL:', decodeError);
            folderName = req.params.folder;
            fileName = req.params.file;
        }
        
        const basePath = config.photos.basePath || 'public/photos';
    
    // Определяем путь к файлу
    let filePath;
    let baseDir;
    
    if (basePath.startsWith('/')) {
        // Абсолютный путь
        baseDir = basePath;
        filePath = path.join(basePath, folderName, fileName);
    } else {
        // Относительный путь от public
        const relativePath = basePath.replace(/^public\//, '');
        baseDir = path.join(__dirname, 'public', relativePath);
        filePath = path.join(baseDir, folderName, fileName);
    }
    
    // Проверка безопасности - файл должен быть внутри baseDir
    // Нормализуем пути для корректного сравнения
    const normalizedFilePath = path.normalize(filePath);
    const normalizedBaseDir = path.normalize(baseDir);
    
    // Проверяем, что файл находится внутри базовой директории
    if (!normalizedFilePath.startsWith(normalizedBaseDir + path.sep) && normalizedFilePath !== normalizedBaseDir) {
        console.error(`Попытка доступа к файлу вне базовой директории: ${normalizedFilePath} (база: ${normalizedBaseDir})`);
        return res.status(403).send('Forbidden');
    }
    
    // Проверяем существование файла
    if (!fs.existsSync(filePath)) {
        console.error(`Файл не найден: ${filePath}`);
        return res.status(404).send('File not found');
    }
    
    // Определяем MIME тип
    const ext = path.extname(fileName).toLowerCase();
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm'
    };
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    
    // Устанавливаем заголовки для правильной обработки файлов
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Кэш на 1 день
    
        // Отправляем файл
        res.sendFile(filePath, (err) => {
            if (err) {
                console.error(`Ошибка отправки файла ${filePath}:`, err);
                if (!res.headersSent) {
                    res.status(500).send('Internal Server Error');
                }
            }
        });
    } catch (error) {
        console.error(`Ошибка при обработке запроса файла:`, error);
        if (!res.headersSent) {
            res.status(500).send('Internal Server Error');
        }
    }
});

// API для получения списка подпапок в photos
app.get('/api/photos/folders', (req, res) => {
    const photosDir = getPhotosDir();
    
    try {
        if (!fs.existsSync(photosDir)) {
            fs.mkdirSync(photosDir, { recursive: true });
            return res.json([]);
        }
        
        const items = fs.readdirSync(photosDir, { withFileTypes: true });
        const folders = items
            .filter(item => item.isDirectory())
            .map(item => item.name)
            .sort();
        
        res.json(folders);
    } catch (error) {
        res.json([]);
    }
});

// API для получения списка фотографий из конкретной подпапки
app.get('/api/photos/:folder', (req, res) => {
    // Декодируем имя папки из URL
    const folderName = decodeURIComponent(req.params.folder);
    const photosDir = getPhotosDir(folderName);
    
    try {
        if (!fs.existsSync(photosDir)) {
            return res.json([]);
        }
        
        // Читаем файлы из директории
        // Используем опцию withFileTypes для правильной обработки файлов с эмодзи
        const files = fs.readdirSync(photosDir, { encoding: 'utf8', withFileTypes: false });
        const mediaFiles = files
            .filter(file => {
                const ext = path.extname(file).toLowerCase();
                return ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4', '.webm'].includes(ext);
            })
            .map(file => {
                try {
                    const filePath = path.join(photosDir, file);
                    const stats = fs.statSync(filePath);
                    const fileDate = stats.mtime || stats.birthtime || new Date();
                    const dateString = fileDate.toISOString().split('T')[0];
                    const ext = path.extname(file).toLowerCase();
                    const isVideo = ['.mp4', '.webm'].includes(ext);
                    return {
                        path: getPhotoUrlPath(folderName, file),
                        date: dateString,
                        type: isVideo ? 'video' : 'image'
                    };
                } catch (error) {
                    const fallbackDate = new Date().toISOString().split('T')[0];
                    const ext = path.extname(file).toLowerCase();
                    const isVideo = ['.mp4', '.webm'].includes(ext);
                    return {
                        path: getPhotoUrlPath(folderName, file),
                        date: fallbackDate,
                        type: isVideo ? 'video' : 'image'
                    };
                }
            });
        
        res.json(mediaFiles);
    } catch (error) {
        console.error('Ошибка при чтении фотографий:', error);
        res.json([]);
    }
});

app.listen(PORT, () => {
    console.log(`🎄 Новогодний сервис запущен на http://localhost:${PORT}`);
});

