// Utilitários compartilhados pelas telas (Dashboard, Empenhos, Histórico).

const fmtMoney = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const fmtMoneyCurto = (v) => new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1,
}).format(v || 0);
const fmtNum = (v) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(v ?? 0);
const escapeHTML = (str) => String(str ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[m]));

/** Percentual no padrão brasileiro: 12,5% */
function pct(v) {
    return `${(parseFloat(v) || 0).toFixed(1).replace('.', ',')}%`;
}

/** '2026-08-12' -> '12/08/2026' (e '2026-08-12 10:30:00' -> '12/08/2026 10:30') */
function dataBR(s) {
    if (!s) return '';
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    if (!m) return escapeHTML(s); // o resultado vai para innerHTML
    return `${m[3]}/${m[2]}/${m[1]}` + (m[4] ? ` ${m[4]}:${m[5]}` : '');
}

/**
 * Converte o que a pessoa digitou em número, aceitando os dois jeitos:
 *   '1.234,56' -> 1234.56   '22,5' -> 22.5   '22.50' -> 22.5   '1.000' -> 1000
 * (Antes, '22.50' virava 2250 porque todo ponto era tratado como milhar.)
 */
function parseNumBR(v) {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').trim().replace(/R\$|\s/g, '');
    if (!s) return 0;
    if (s.includes(',')) {
        s = s.replace(/\./g, '').replace(',', '.');
    } else if (s.includes('.')) {
        const umPontoDecimal = (s.match(/\./g) || []).length === 1 && /\.\d{1,2}$/.test(s);
        if (!umPontoDecimal) s = s.replace(/\./g, '');
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
}

/** Cor das barras de progresso: uma só (azul do "liquidado"); verde quando completa.
 *  Percentual baixo não é erro, então nada de vermelho aqui: vermelho fica para atraso. */
function corPct(v) {
    return v >= 99.95 ? 'var(--green)' : 'var(--liq)';
}

/** Valor em R$ para tabelas e cartões: zero aparece apagado, para o olho ir direto ao que importa. */
function dinheiro(v) {
    return Math.abs(v || 0) < 0.005 ? `<span class="zero">${fmtMoney(0)}</span>` : fmtMoney(v);
}

/** Célula de % com mini barra de progresso. */
function pctCell(v, rotulo = 'liquidado') {
    const p = Math.min(100, Math.max(0, parseFloat(v) || 0));
    return `<div class="pct-cell" title="${pct(v)} ${rotulo}">
        <span class="pct-num">${pct(v)}</span>
        <span class="progress"><span style="width:${p}%;background:${corPct(p)}"></span></span>
    </div>`;
}

/** fetch que lança erro legível quando a API falha (ex.: banco Neon dormindo)
 *  e manda para o login quando a sessão expira. */
async function fetchJSON(url, opts) {
    let res;
    try {
        res = await fetch(url, opts);
    } catch {
        throw new Error('Sem conexão com o servidor.');
    }
    let data = null;
    try { data = await res.json(); } catch { /* corpo não-JSON */ }
    if (res.status === 401) {
        location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
        throw new Error('Sessão expirada. Entre novamente.');
    }
    if (!res.ok && !(data && 'ok' in data)) {
        throw new Error((data && (data.mensagem || data.error)) || `Erro ${res.status} ao carregar dados.`);
    }
    return data;
}

/** POST/PUT/DELETE com JSON. */
function enviarJSON(url, metodo, corpo) {
    return fetchJSON(url, {
        method: metodo, headers: { 'Content-Type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
}

// ---------- Toast ----------
let toastTimer;
function showToast(msg, type = '') {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.className = 'toast', type === 'error' ? 5000 : 3500);
}

// ---------- Ordenação de tabelas ----------
// Cabeçalhos ordenáveis: <th data-key="campo" [data-default="desc"]>
function ordenar(rows, key, dir) {
    if (!key) return rows;
    return [...rows].sort((a, b) => {
        const x = a[key], y = b[key];
        if (typeof x === 'number' || typeof y === 'number') return ((+x || 0) - (+y || 0)) * dir;
        return String(x ?? '').localeCompare(String(y ?? ''), 'pt-BR', { numeric: true, sensitivity: 'base' }) * dir;
    });
}

function ativarOrdenacao(table, sortState, onChange) {
    table.querySelectorAll('th[data-key]').forEach(th => {
        th.tabIndex = 0;
        th.classList.add('sortable');
        const go = () => {
            if (sortState.key === th.dataset.key) sortState.dir *= -1;
            else { sortState.key = th.dataset.key; sortState.dir = th.dataset.default === 'desc' ? -1 : 1; }
            table.querySelectorAll('th[data-key]').forEach(t => t.removeAttribute('aria-sort'));
            th.setAttribute('aria-sort', sortState.dir > 0 ? 'ascending' : 'descending');
            onChange();
        };
        th.addEventListener('click', go);
        th.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
        });
    });
}

/** Linha de "carregando" para tabelas. */
function linhaCarregando(colspan) {
    return `<tr><td colspan="${colspan}" class="loading-row"><span class="spinner"></span> Carregando…</td></tr>`;
}

/** Remove acentos e caixa para busca. */
const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Reduz a fonte de valores grandes (ex.: R$ 1.234.567,89) até caberem no card. */
function ajustarValores(container) {
    if (!container) return;
    container.querySelectorAll('.kpi-value').forEach(el => {
        el.style.fontSize = '';
        let tam = parseFloat(getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth && tam > 14) {
            tam -= 1;
            el.style.fontSize = tam + 'px';
        }
    });
}
let _ajusteTimer;
window.addEventListener('resize', () => {
    clearTimeout(_ajusteTimer);
    _ajusteTimer = setTimeout(() => ajustarValores(document.getElementById('kpis')), 150);
});

/** Contador vermelho no item "Empenhos" da barra: pedidos atrasados + NFs a pagar. */
function marcarPendencias(s) {
    const el = document.getElementById('navPend');
    if (!el || !s) return;
    const atrasados = s.pedidos_atrasados || 0, nfs = s.nfs_a_pagar || 0, n = atrasados + nfs;
    el.hidden = !n;
    el.textContent = n > 99 ? '99+' : String(n);
    const txt = `${atrasados} pedido(s) atrasado(s) e ${nfs} NF(s) a pagar`;
    el.title = txt;
    el.setAttribute('aria-label', txt);
}

/** Botão "×" no canto de todo modal (além do Cancelar, do Esc e do clique fora). */
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.modal > .modal-box').forEach(box => {
        if (box.querySelector('.modal-x')) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'modal-x';
        b.setAttribute('aria-label', 'Fechar');
        b.innerHTML = ico('x');
        b.addEventListener('click', () => { box.closest('.modal').style.display = 'none'; });
        box.prepend(b);
    });
});

/** Nota do fornecedor (0 a 10) = % de pedidos entregues no prazo, com o prazo médio real ao lado. */
function notaFornecedorHTML(f, compacto = false) {
    const um = (v) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
    const prazo = f.prazo_medio !== null && f.prazo_medio !== undefined
        ? `entrega em ${um(f.prazo_medio)} dia${f.prazo_medio === 1 ? '' : 's'} em média` : '';
    if (f.nota === null || f.nota === undefined) {
        return prazo ? `<span class="nota-forn"><span class="nota-sub">${prazo}<br>sem pedidos com prazo para dar nota</span></span>`
            : '<span class="muted">—</span>';
    }
    const cls = f.nota >= 8 ? 'ok' : f.nota >= 6 ? 'atencao' : 'critico';
    const dica = `${f.no_prazo} de ${f.avaliados} pedido(s) com prazo foram entregues em dia` +
        (f.atrasados_abertos ? ` (${f.atrasados_abertos} em atraso agora)` : '');
    return `<span class="nota-forn" title="${escapeHTML(dica)}">
        <span class="nota-num ${cls}">${ico('star')}${um(f.nota)}</span>
        <span class="nota-sub">${f.no_prazo} de ${f.avaliados} no prazo${compacto || !prazo ? '' : `<br>${prazo}`}${compacto && prazo ? ` · ${prazo}` : ''}</span></span>`;
}
