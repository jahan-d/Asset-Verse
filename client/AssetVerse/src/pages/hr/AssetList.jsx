import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../hooks/useAxiosSecure";
import { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";

const AssetList = () => {
    const axiosSecure = useAxiosSecure();
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState(""); // "Returnable", "Non-returnable", "Available"
    const [editingAsset, setEditingAsset] = useState(null);
    const [saving, setSaving] = useState(false);

    const { data: assets = [], refetch } = useQuery({
        queryKey: ['hr-assets', search, filter],
        queryFn: async () => {
            const params = new URLSearchParams();
            if (search) params.append('search', search);
            if (filter === "Available") params.append('available', 'true');
            const res = await axiosSecure.get(`/api/assets?${params.toString()}`);
            return Array.isArray(res.data) ? res.data : [];
        }
    });

    const handleDelete = async (id) => {
        if (!window.confirm("Are you sure you want to delete this asset?")) return;
        try {
            await axiosSecure.delete(`/api/assets/${id}`);
            toast.success("Asset deleted successfully");
            refetch();
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.message || "Failed to delete asset");
        }
    };

    const openEditModal = (asset) => {
        setEditingAsset({
            _id: asset._id,
            productName: asset.productName || "",
            productImage: asset.productImage || "",
            productType: asset.productType || "Returnable",
            productQuantity: asset.productQuantity ?? 0,
        });
        document.getElementById('edit_asset_modal').showModal();
    };

    const handleUpdate = async (e) => {
        e.preventDefault();
        if (!editingAsset) return;
        setSaving(true);
        try {
            await axiosSecure.patch(`/api/assets/${editingAsset._id}`, {
                productName: editingAsset.productName,
                productImage: editingAsset.productImage,
                productType: editingAsset.productType,
                productQuantity: parseInt(editingAsset.productQuantity, 10),
            });
            toast.success("Asset updated successfully");
            document.getElementById('edit_asset_modal').close();
            setEditingAsset(null);
            refetch();
        } catch (error) {
            console.error(error);
            toast.error(error.response?.data?.message || "Failed to update asset");
        } finally {
            setSaving(false);
        }
    };

    // Filter by type client-side
    const filteredAssets = assets.filter(asset => {
        if (!filter || filter === "Available") return true;
        return asset.productType === filter;
    });

    return (
        <div className="p-4 md:p-10">
            <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
                <h2 className="text-3xl font-bold">Asset Inventory</h2>
                <Link to="/hr/add-asset" className="btn btn-primary text-white">
                    + Add New Asset
                </Link>
            </div>

            {/* Filters/Search */}
            <div className="flex flex-col md:flex-row gap-4 mb-6">
                <input
                    type="text"
                    placeholder="Search by name..."
                    className="input input-bordered w-full md:w-80"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                <select
                    className="select select-bordered"
                    onChange={(e) => setFilter(e.target.value)}
                    value={filter}
                >
                    <option value="">All Types</option>
                    <option value="Returnable">Returnable</option>
                    <option value="Non-returnable">Non-returnable</option>
                    <option value="Available">Available Stock</option>
                </select>
            </div>

            <div className="overflow-x-auto bg-base-100 shadow-xl rounded-xl">
                <table className="table">
                    <thead className="bg-base-200">
                        <tr>
                            <th>Product Name</th>
                            <th>Type</th>
                            <th>Quantity</th>
                            <th>Date Added</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredAssets.length === 0 ? (
                            <tr><td colSpan="5" className="text-center p-4">No assets found.</td></tr>
                        ) : (
                            (Array.isArray(filteredAssets) ? filteredAssets : []).map(asset => (
                                <tr key={asset._id}>
                                    <td>
                                        <div className="flex items-center gap-3">
                                            <div className="avatar">
                                                <div className="mask mask-squircle w-12 h-12">
                                                    <img src={asset.productImage} alt={asset.productName} />
                                                </div>
                                            </div>
                                            <div>
                                                <div className="font-bold">{asset.productName}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>
                                        <div className={`badge ${asset.productType === 'Returnable' ? 'badge-warning' : 'badge-ghost'}`}>
                                            {asset.productType}
                                        </div>
                                    </td>
                                    <td>
                                        {asset.availableQuantity} / {asset.productQuantity}
                                    </td>
                                    <td>{new Date(asset.dateAdded).toLocaleDateString()}</td>
                                    <th>
                                        <button onClick={() => openEditModal(asset)} className="btn btn-ghost btn-xs">Edit</button>
                                        <button onClick={() => handleDelete(asset._id)} className="btn btn-ghost btn-xs text-error">Delete</button>
                                    </th>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Edit Asset Modal */}
            <dialog id="edit_asset_modal" className="modal">
                <div className="modal-box">
                    <h3 className="font-bold text-lg mb-4">Edit Asset</h3>
                    {editingAsset && (
                        <form onSubmit={handleUpdate} className="space-y-4">
                            <div className="form-control">
                                <label className="label">
                                    <span className="label-text font-semibold">Product Name</span>
                                </label>
                                <input
                                    type="text"
                                    className="input input-bordered w-full"
                                    value={editingAsset.productName}
                                    onChange={(e) => setEditingAsset({ ...editingAsset, productName: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="form-control">
                                <label className="label">
                                    <span className="label-text font-semibold">Image URL</span>
                                </label>
                                <input
                                    type="url"
                                    className="input input-bordered w-full"
                                    value={editingAsset.productImage}
                                    onChange={(e) => setEditingAsset({ ...editingAsset, productImage: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="form-control">
                                    <label className="label">
                                        <span className="label-text font-semibold">Product Type</span>
                                    </label>
                                    <select
                                        className="select select-bordered w-full"
                                        value={editingAsset.productType}
                                        onChange={(e) => setEditingAsset({ ...editingAsset, productType: e.target.value })}
                                    >
                                        <option value="Returnable">Returnable</option>
                                        <option value="Non-returnable">Non-returnable</option>
                                    </select>
                                </div>
                                <div className="form-control">
                                    <label className="label">
                                        <span className="label-text font-semibold">Quantity</span>
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        className="input input-bordered w-full"
                                        value={editingAsset.productQuantity}
                                        onChange={(e) => setEditingAsset({ ...editingAsset, productQuantity: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>
                            <div className="modal-action">
                                <button
                                    type="button"
                                    className="btn"
                                    onClick={() => document.getElementById('edit_asset_modal').close()}
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary text-white" disabled={saving}>
                                    {saving ? "Saving..." : "Save Changes"}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </dialog>
        </div>
    );
};

export default AssetList;
