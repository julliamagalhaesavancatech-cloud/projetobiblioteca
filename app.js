import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { 
    getFirestore, 
    collection, 
    addDoc, 
    onSnapshot, 
    doc, 
    updateDoc, 
    deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// 1. CONFIGURAÇÃO DE TEMA
const themeToggleBtn = document.getElementById("theme-toggle");
const currentTheme = localStorage.getItem("theme");

if (currentTheme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    if (themeToggleBtn) themeToggleBtn.textContent = "☀️ Modo Claro";
}

if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        if (isDark) {
            document.documentElement.removeAttribute("data-theme");
            localStorage.setItem("theme", "light");
            themeToggleBtn.textContent = "🌙 Modo Escuro";
        } else {
            document.documentElement.setAttribute("data-theme", "dark");
            localStorage.setItem("theme", "dark");
            themeToggleBtn.textContent = "☀️ Modo Claro";
        }
        updateDashboard();
    });
}

// 2. CONFIGURAÇÃO DO FIREBASE
const firebaseConfig = {
  apiKey: "AIzaSyDsr1L8TyuC5aS4P1qUhLjoE0snBzDMz2E",
  authDomain: "sistemabiblioteca-ce29b.firebaseapp.com",
  projectId: "sistemabiblioteca-ce29b",
  storageBucket: "sistemabiblioteca-ce29b.firebasestorage.app",
  messagingSenderId: "1001867625362",
  appId: "1:1001867625362:web:798a3ac15e3d3fc836374b"
};

let db = null;
let booksCollection = null;
let readersCollection = null;
let loansCollection = null;

try {
    const firebaseApp = initializeApp(firebaseConfig);
    db = getFirestore(firebaseApp);
    booksCollection = collection(db, "books");
    readersCollection = collection(db, "readers");
    loansCollection = collection(db, "loans");
} catch (error) {
    console.warn("Firebase não configurado ou chaves inválidas:", error);
}

// ESTADOS LOCAIS
let booksState = [];
let readersState = [];
let historyState = [];
let currentSortKey = null;
let currentFilterStatus = "all";
let html5QrCode = null;

// ELEMENTOS DO DOM
const bookForm = document.getElementById("book-form");
const bookIdInput = document.getElementById("book-id");
const titleInput = document.getElementById("title");
const authorInput = document.getElementById("author");
const yearInput = document.getElementById("year");
const statusInput = document.getElementById("status");
const borrowerSelect = document.getElementById("borrower-id");
const dueDateInput = document.getElementById("due-date");
const borrowFields = document.querySelectorAll(".borrow-field");

const formTitle = document.getElementById("form-title");
const btnSave = document.getElementById("btn-save");
const btnCancel = document.getElementById("btn-cancel");
const booksList = document.getElementById("books-list");
const searchInput = document.getElementById("search-input");

const readerForm = document.getElementById("reader-form");
const readerNameInput = document.getElementById("reader-name");
const readerClassInput = document.getElementById("reader-class");
const readerContactInput = document.getElementById("reader-contact");
const readersList = document.getElementById("readers-list");
const historyList = document.getElementById("history-list");

// Sanitização contra XSS
function sanitizeHTML(str) {
    if (!str) return "";
    const temp = document.createElement('div');
    temp.textContent = str;
    return temp.innerHTML;
}

// ALTERNÂNCIA DE ABAS
document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
        e.preventDefault();
        document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
        document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
        
        btn.classList.add("active");
        const tabId = btn.getAttribute("data-tab");
        const targetTab = document.getElementById(tabId);
        if (targetTab) targetTab.classList.add("active");
    });
});

// EXIBIR/OCULTAR CAMPOS DE EMPRÉSTIMO
if (statusInput) {
    statusInput.addEventListener("change", () => {
        const isEmprestado = statusInput.value === "Emprestado";
        borrowFields.forEach(el => el.style.display = isEmprestado ? "flex" : "none");
        if (!isEmprestado) {
            borrowerSelect.value = "";
            dueDateInput.value = "";
        } else {
            const defaultDueDate = new Date();
            defaultDueDate.setDate(defaultDueDate.getDate() + 14);
            dueDateInput.value = defaultDueDate.toISOString().split("T")[0];
        }
    });
}

// 3. LISTENERS DO FIRESTORE
if (booksCollection && readersCollection && loansCollection) {
    onSnapshot(booksCollection, (snapshot) => {
        booksState = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderBooks();
        updateDashboard();
    }, err => console.error("Erro ao sincronizar livros:", err));

    onSnapshot(readersCollection, (snapshot) => {
        readersState = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderReaders();
        updateBorrowerOptions();
        renderBooks();
    }, err => console.error("Erro ao sincronizar leitores:", err));

    onSnapshot(loansCollection, (snapshot) => {
        historyState = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderHistory();
    }, err => console.error("Erro ao sincronizar histórico:", err));
}

function updateBorrowerOptions() {
    if (!borrowerSelect) return;
    borrowerSelect.innerHTML = `<option value="">Selecione um leitor...</option>`;
    readersState.forEach(reader => {
        const option = document.createElement("option");
        option.value = reader.id;
        option.textContent = `${reader.name} (${reader.classInfo})`;
        borrowerSelect.appendChild(option);
    });
}

// 4. RENDERIZAÇÃO E DELEGAÇÃO - LIVROS
function renderBooks() {
    if (!booksList) return;
    const filterText = searchInput ? searchInput.value.toLowerCase().trim() : "";
    const today = new Date().toISOString().split("T")[0];

    let filtered = booksState.filter(book => {
        const reader = readersState.find(r => r.id === book.borrowerId);
        const readerName = reader ? reader.name.toLowerCase() : "";
        const matchesSearch = (book.title || "").toLowerCase().includes(filterText) || 
                              (book.author || "").toLowerCase().includes(filterText) ||
                              readerName.includes(filterText);
        
        let matchesStatus = true;
        if (currentFilterStatus === "Disponível") matchesStatus = book.status === "Disponível";
        if (currentFilterStatus === "Emprestado") matchesStatus = book.status === "Emprestado" && (!book.dueDate || book.dueDate >= today);
        if (currentFilterStatus === "Atrasado") matchesStatus = book.status === "Emprestado" && book.dueDate && book.dueDate < today;

        return matchesSearch && matchesStatus;
    });

    if (currentSortKey === 'title') filtered.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (currentSortKey === 'year') filtered.sort((a, b) => (a.year || 0) - (b.year || 0));

    booksList.innerHTML = "";

    if (filtered.length === 0) {
        booksList.innerHTML = `<tr><td colspan="7" style="text-align:center;">Nenhum livro cadastrado ou encontrado.</td></tr>`;
        return;
    }

    filtered.forEach(book => {
        const tr = document.createElement("tr");
        const reader = readersState.find(r => r.id === book.borrowerId);
        
        let isLate = false;
        if (book.status === "Emprestado" && book.dueDate && book.dueDate < today) {
            isLate = true;
        }

        let statusTag = `<span class="badge badge-disponivel">Disponível</span>`;
        if (book.status === "Emprestado") {
            statusTag = isLate 
                ? `<span class="badge badge-atrasado">Atrasado</span>` 
                : `<span class="badge badge-emprestado">Emprestado</span>`;
        }

        let quickActions = '';
        if (book.status === "Emprestado") {
            quickActions = `
                <button type="button" class="btn-action btn-return" data-id="${book.id}">Devolver</button>
                <button type="button" class="btn-action btn-renew" data-id="${book.id}">+7 Dias</button>
            `;
        }

        tr.innerHTML = `
            <td>${sanitizeHTML(book.title)}</td>
            <td>${sanitizeHTML(book.author)}</td>
            <td>${sanitizeHTML(String(book.year))}</td>
            <td>${statusTag}</td>
            <td>${reader ? sanitizeHTML(reader.name) : "-"}</td>
            <td>${book.dueDate ? sanitizeHTML(book.dueDate) : "-"}</td>
            <td>
                ${quickActions}
                <button type="button" class="btn-action btn-edit" data-id="${book.id}">Editar</button>
                <button type="button" class="btn-action btn-delete" data-id="${book.id}">Excluir</button>
            </td>
        `;

        booksList.appendChild(tr);
    });
}

if (booksList) {
    booksList.addEventListener("click", async (e) => {
        const target = e.target;
        const id = target.getAttribute("data-id");
        if (!id) return;

        const book = booksState.find(b => b.id === id);
        if (!book) return;

        if (target.classList.contains("btn-return")) {
            if (confirm(`Confirmar devolução do livro "${book.title}"?`)) {
                try {
                    const reader = readersState.find(r => r.id === book.borrowerId);
                    await addDoc(loansCollection, {
                        bookTitle: book.title,
                        readerName: reader ? reader.name : "Desconhecido",
                        borrowDate: book.borrowDate || "Não registrada",
                        returnDate: new Date().toISOString().split("T")[0]
                    });

                    await updateDoc(doc(db, "books", id), {
                        status: "Disponível",
                        borrowerId: null,
                        dueDate: null,
                        borrowDate: null
                    });
                    alert("Livro devolvido com sucesso e registrado no histórico!");
                } catch (err) {
                    alert("Erro ao devolver livro: " + err.message);
                }
            }
        }

        if (target.classList.contains("btn-renew")) {
            try {
                const currentDue = book.dueDate ? new Date(book.dueDate) : new Date();
                currentDue.setDate(currentDue.getDate() + 7);
                const newDueDate = currentDue.toISOString().split("T")[0];

                await updateDoc(doc(db, "books", id), {
                    dueDate: newDueDate
                });
                alert(`Empréstimo renovado com sucesso! Nova data de devolução: ${newDueDate}`);
            } catch (err) {
                alert("Erro ao renovar empréstimo: " + err.message);
            }
        }

        if (target.classList.contains("btn-edit")) {
            handleEditBook(book);
        }

        if (target.classList.contains("btn-delete")) {
            if (confirm("Tem certeza que deseja excluir este livro?")) {
                try {
                    await deleteDoc(doc(db, "books", id));
                } catch (err) {
                    alert("Erro ao excluir livro: " + err.message);
                }
            }
        }
    });
}

// 5. RENDERIZAÇÃO E DELEGAÇÃO - LEITORES
function renderReaders() {
    if (!readersList) return;
    readersList.innerHTML = "";
    if (readersState.length === 0) {
        readersList.innerHTML = `<tr><td colspan="4" style="text-align:center;">Nenhum leitor cadastrado.</td></tr>`;
        return;
    }

    readersState.forEach(reader => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${sanitizeHTML(reader.name)}</td>
            <td>${sanitizeHTML(reader.classInfo)}</td>
            <td>${sanitizeHTML(reader.contact)}</td>
            <td>
                <button type="button" class="btn-action btn-delete btn-delete-reader" data-id="${reader.id}">Excluir</button>
            </td>
        `;
        readersList.appendChild(tr);
    });
}

if (readersList) {
    readersList.addEventListener("click", async (e) => {
        const target = e.target;
        if (target.classList.contains("btn-delete-reader")) {
            const id = target.getAttribute("data-id");
            const hasActiveLoan = booksState.some(b => b.borrowerId === id && b.status === "Emprestado");
            if (hasActiveLoan) {
                return alert("Não é possível excluir este leitor porque ele possui um livro emprestado em seu nome!");
            }

            if (id && confirm("Deseja excluir este leitor?")) {
                try {
                    await deleteDoc(doc(db, "readers", id));
                } catch (err) {
                    alert("Erro ao excluir leitor: " + err.message);
                }
            }
        }
    });
}

// 6. HISTÓRICO
function renderHistory() {
    if (!historyList) return;
    historyList.innerHTML = "";

    if (historyState.length === 0) {
        historyList.innerHTML = `<tr><td colspan="4" style="text-align:center;">Nenhum histórico de devolução registrado.</td></tr>`;
        return;
    }

    historyState.forEach(item => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${sanitizeHTML(item.bookTitle)}</td>
            <td>${sanitizeHTML(item.readerName)}</td>
            <td>${sanitizeHTML(item.borrowDate)}</td>
            <td>${sanitizeHTML(item.returnDate)}</td>
        `;
        historyList.appendChild(tr);
    });
}

// 7. GOOGLE BOOKS API & SCANNER DE CÂMERA (CÓDIGO DE BARRAS)
const btnIsbnSearch = document.getElementById("btn-isbn-search");
const isbnInput = document.getElementById("isbn-input");
const btnScanBarcode = document.getElementById("btn-scan-barcode");
const scannerContainer = document.getElementById("barcode-scanner-container");

// BUSCA POR ISBN VIA GOOGLE BOOKS
if (btnIsbnSearch) {
    btnIsbnSearch.addEventListener("click", fetchBookByISBN);
}

async function fetchBookByISBN() {
    const isbn = isbnInput.value.trim().replace(/-/g, "");
    if (!isbn) return alert("Por favor, digite ou escaneie um código ISBN válido.");

    try {
        btnIsbnSearch.textContent = "Buscando...";
        const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`);
        const data = await res.json();

        if (data.totalItems > 0) {
            const bookInfo = data.items[0].volumeInfo;
            titleInput.value = bookInfo.title || "";
            authorInput.value = bookInfo.authors ? bookInfo.authors.join(", ") : "";
            if (bookInfo.publishedDate) {
                yearInput.value = bookInfo.publishedDate.substring(0, 4);
            }
            alert("Dados do livro encontrados no Google Books e preenchidos!");
        } else {
            alert("Nenhum livro encontrado com este ISBN na API externa.");
        }
    } catch (err) {
        alert("Erro ao buscar ISBN: " + err.message);
    } finally {
        btnIsbnSearch.textContent = "Buscar ISBN";
    }
}

// LÓGICA DO SCANNER COM TROCA DE CORES NO BOTÃO
if (btnScanBarcode) {
    btnScanBarcode.addEventListener("click", () => {
        if (html5QrCode && html5QrCode.isScanning) {
            stopBarcodeScanner(true);
        } else {
            startBarcodeScanner();
        }
    });
}

function startBarcodeScanner() {
    scannerContainer.style.display = "block";
    
    // Cor VERMELHA enquanto está escaneando
    btnScanBarcode.className = "btn btn-barcode-scanning";
    btnScanBarcode.innerHTML = "🛑 Parar Escaneamento";

    html5QrCode = new Html5Qrcode("interactive-reader");
    const config = { fps: 10, qrbox: { width: 280, height: 160 } };

    html5QrCode.start(
        { facingMode: "environment" },
        config,
        onBarcodeDetected,
        () => { /* ignorar falhas normais entre quadros */ }
    ).catch(err => {
        console.error("Erro ao acessar câmera:", err);
        alert("Erro ao acessar a câmera do dispositivo: " + err);
        stopBarcodeScanner(true);
    });
}

function onBarcodeDetected(decodedText) {
    // Cor VERDE após detecção/leitura do livro
    btnScanBarcode.className = "btn btn-barcode-success";
    btnScanBarcode.innerHTML = `✅ Livro Detetado!`;

    if (isbnInput) isbnInput.value = decodedText;

    // Para a câmera mantendo o estado do botão
    stopBarcodeScanner(false);

    // Tenta encontrar automaticamente no acervo local ou busca via API
    const localBook = booksState.find(b => b.title.includes(decodedText) || b.id === decodedText);
    if (localBook) {
        handleEditBook(localBook);
    } else {
        fetchBookByISBN();
    }

    // Retorna o botão ao estado padrão após 3.5 segundos
    setTimeout(() => {
        btnScanBarcode.className = "btn btn-barcode-default";
        btnScanBarcode.innerHTML = "📷 Escanear Código de Barras";
    }, 3500);
}

function stopBarcodeScanner(resetButton = true) {
    if (html5QrCode && html5QrCode.isScanning) {
        html5QrCode.stop().then(() => {
            html5QrCode.clear();
            scannerContainer.style.display = "none";
            if (resetButton) {
                btnScanBarcode.className = "btn btn-barcode-default";
                btnScanBarcode.innerHTML = "📷 Escanear Código de Barras";
            }
        }).catch(err => console.error(err));
    } else {
        scannerContainer.style.display = "none";
        if (resetButton) {
            btnScanBarcode.className = "btn btn-barcode-default";
            btnScanBarcode.innerHTML = "📷 Escanear Código de Barras";
        }
    }
}

// 8. FORMULÁRIOS DE CADASTRO
if (bookForm) {
    bookForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!db) return alert("Configure suas chaves do Firebase!");

        const id = bookIdInput.value;
        const isEmprestado = statusInput.value === "Emprestado";

        const bookData = {
            title: titleInput.value.trim(),
            author: authorInput.value.trim(),
            year: Number(yearInput.value),
            status: statusInput.value,
            borrowerId: isEmprestado ? borrowerSelect.value : null,
            dueDate: isEmprestado ? dueDateInput.value : null,
            borrowDate: isEmprestado ? new Date().toISOString().split("T")[0] : null
        };

        try {
            if (id) {
                await updateDoc(doc(db, "books", id), bookData);
                alert("Livro atualizado com sucesso!");
            } else {
                await addDoc(booksCollection, bookData);
                alert("Livro cadastrado com sucesso!");
            }
            resetBookForm();
        } catch (err) {
            console.error("Erro ao salvar livro:", err);
            alert("Erro ao salvar: " + err.message);
        }
    });
}

if (readerForm) {
    readerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!db) return alert("Configure suas chaves do Firebase!");

        try {
            await addDoc(readersCollection, {
                name: readerNameInput.value.trim(),
                classInfo: readerClassInput.value.trim(),
                contact: readerContactInput.value.trim()
            });
            readerForm.reset();
            alert("Leitor cadastrado com sucesso!");
        } catch (err) {
            console.error("Erro ao cadastrar leitor:", err);
            alert("Erro ao cadastrar leitor: " + err.message);
        }
    });
}

function handleEditBook(book) {
    bookIdInput.value = book.id;
    titleInput.value = book.title;
    authorInput.value = book.author;
    yearInput.value = book.year;
    statusInput.value = book.status;

    const isEmprestado = book.status === "Emprestado";
    borrowFields.forEach(el => el.style.display = isEmprestado ? "flex" : "none");
    borrowerSelect.value = book.borrowerId || "";
    dueDateInput.value = book.dueDate || "";

    formTitle.textContent = "Editar Livro";
    btnSave.textContent = "Atualizar Livro";
    btnCancel.style.display = "inline-block";
}

if (btnCancel) {
    btnCancel.addEventListener("click", resetBookForm);
}

function resetBookForm() {
    bookForm.reset();
    bookIdInput.value = "";
    if (isbnInput) isbnInput.value = "";
    borrowFields.forEach(el => el.style.display = "none");
    formTitle.textContent = "Cadastrar Novo Livro";
    btnSave.textContent = "Salvar Livro";
    btnCancel.style.display = "none";
}

// 9. DASHBOARD E GRÁFICO (CHART.JS)
function updateDashboard() {
    const today = new Date().toISOString().split("T")[0];
    const total = booksState.length;
    const disponiveis = booksState.filter(b => b.status === "Disponível").length;
    const emprestados = booksState.filter(b => b.status === "Emprestado" && (!b.dueDate || b.dueDate >= today)).length;
    const atrasados = booksState.filter(b => b.status === "Emprestado" && b.dueDate && b.dueDate < today).length;

    const statTotal = document.getElementById("stat-total");
    const statDisponiveis = document.getElementById("stat-disponiveis");
    const statEmprestados = document.getElementById("stat-emprestados");
    const statAtrasados = document.getElementById("stat-atrasados");

    if (statTotal) statTotal.textContent = total;
    if (statDisponiveis) statDisponiveis.textContent = disponiveis;
    if (statEmprestados) statEmprestados.textContent = emprestados;
    if (statAtrasados) statAtrasados.textContent = atrasados;

    renderChart(disponiveis, emprestados, atrasados);
}

function renderChart(disponiveis, emprestados, atrasados) {
    const ctx = document.getElementById("booksChart");
    if (!ctx || typeof Chart === "undefined") return;

    const existingChart = Chart.getChart("booksChart");
    if (existingChart) {
        existingChart.destroy();
    }

    const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text-color').trim() || '#1e293b';
    const cardBg = getComputedStyle(document.documentElement).getPropertyValue('--card-bg').trim() || '#ffffff';

    new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Disponíveis', 'Emprestados', 'Em Atraso'],
            datasets: [{
                data: [disponiveis, emprestados, atrasados],
                backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
                borderWidth: 2,
                borderColor: cardBg
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: textColor,
                        font: { family: 'Segoe UI, sans-serif', weight: '600' }
                    }
                }
            },
            cutout: '65%'
        }
    });
}

// 10. FILTROS E EXPORTAÇÃO EM CSV
if (searchInput) searchInput.addEventListener("input", renderBooks);

document.querySelectorAll(".btn-filter").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".btn-filter").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilterStatus = btn.getAttribute("data-filter");
        renderBooks();
    });
});

const sortTitleBtn = document.getElementById("sort-title");
if (sortTitleBtn) sortTitleBtn.addEventListener("click", () => { currentSortKey = 'title'; renderBooks(); });

const sortYearBtn = document.getElementById("sort-year");
if (sortYearBtn) sortYearBtn.addEventListener("click", () => { currentSortKey = 'year'; renderBooks(); });

const btnExportCsv = document.getElementById("btn-export-csv");
if (btnExportCsv) {
    btnExportCsv.addEventListener("click", () => {
        if (booksState.length === 0) return alert("Não há dados para exportar.");

        let csvContent = "data:text/csv;charset=utf-8,Titulo,Autor,Ano,Status,Leitor,Devolucao\n";
        
        booksState.forEach(b => {
            const reader = readersState.find(r => r.id === b.borrowerId);
            const readerName = reader ? reader.name : "-";
            const row = `"${b.title}","${b.author}",${b.year},"${b.status}","${readerName}","${b.dueDate || '-'}"`;
            csvContent += row + "\n";
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `acervo_bibliotech_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    });
}