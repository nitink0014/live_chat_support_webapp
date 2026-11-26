
const StatusBadge = ({ status }) => {
    const styles = {
        active: 'bg-emerald-50 text-emerald-700',
        online: 'bg-emerald-50 text-emerald-700',
        open: 'bg-blue-50 text-blue-700',
        pending: 'bg-amber-50 text-amber-700',
        invited: 'bg-amber-50 text-amber-700',
        inactive: 'bg-slate-100 text-slate-600',
        closed: 'bg-slate-100 text-slate-600',
        offline: 'bg-slate-100 text-slate-600',
    };

    const normalizedStatus = String(status || '').toLowerCase();

    return (
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
            styles[normalizedStatus] || 'bg-slate-100 text-slate-600'
        }`}>
            {status || 'Unknown'}
        </span>
    );
};

export default StatusBadge;
