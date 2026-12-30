const express = require("express");
const app = express();
require("dotenv").config();
const cors = require("cors");
const jwt = require("jsonwebtoken");
const Stripe = require("stripe");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const admin = require("firebase-admin");

const port = process.env.PORT || 5000;

// Middleware
app.use(express.json());
const extraOrigins = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const corsOrigins = [
    "http://localhost:5173",
    "https://assetverse-16573.web.app",
    "https://assetverse-16573.firebaseapp.com",
    ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.trim()] : []),
    ...extraOrigins
];

const corsOptions = {
    origin: [...new Set(corsOrigins)],
    credentials: true,
    optionSuccessStatus: 200,
};
app.use(cors(corsOptions));

const stripe = process.env.STRIPE_SECRET_KEY ? Stripe(process.env.STRIPE_SECRET_KEY) : null;
if (!stripe) {
    console.warn("Stripe Warning: STRIPE_SECRET_KEY is not set.");
}

// Firebase Admin Initialization (Production-Ready)
let firebaseAdminReady = false;
let firebaseInitError = null;
try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        const saContent = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
        let serviceAccount;

        if (saContent.startsWith("{")) {
            serviceAccount = JSON.parse(saContent);
        } else {
            const saPath = saContent.startsWith("./") ? saContent : `./${saContent}`;
            serviceAccount = require(saPath);
        }

        if (!admin.apps.length) {
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount)
            });
        }
        firebaseAdminReady = true;
        console.log("Firebase Admin Initialized Successfully");
    } else {
        const serviceAccount = require("./serviceAccountKey.json");
        if (!admin.apps.length) {
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount)
            });
        }
        firebaseAdminReady = true;
        console.log("Firebase Admin Initialized via serviceAccountKey.json");
    }
} catch (error) {
    firebaseInitError = error.message;
    console.error("Firebase Admin Init Error:", error.message);
}

// MongoDB Connection Helper (Serverless-Safe with Caching & Timeout)
const uri = process.env.MONGO_URI;
if (!uri) {
    console.error("Critical: MONGO_URI is not set in environment variables.");
}

const client = uri
    ? new MongoClient(uri, {
        serverApi: {
            version: ServerApiVersion.v1,
            strict: true,
            deprecationErrors: true,
        },
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
    })
    : null;

const db = client ? client.db("AssetVerse") : null;
const usersCollection = db ? db.collection("users") : null;
const assetsCollection = db ? db.collection("assets") : null;
const requestsCollection = db ? db.collection("requests") : null;
const employeeAffiliationsCollection = db ? db.collection("employeeAffiliations") : null;
const packagesCollection = db ? db.collection("packages") : null;
const paymentsCollection = db ? db.collection("payments") : null;

let dbConnectPromise = null;
let packagesSeeded = false;

async function ensureDbConnected() {
    if (!client) {
        const err = new Error("Database is not configured (MONGO_URI missing).");
        err.statusCode = 503;
        throw err;
    }

    if (!dbConnectPromise) {
        dbConnectPromise = client.connect().catch((err) => {
            dbConnectPromise = null;
            err.statusCode = 503;
            throw err;
        });
    }

    await dbConnectPromise;

    if (!packagesSeeded) {
        const packageCount = await packagesCollection.countDocuments();
        if (packageCount === 0) {
            await packagesCollection.insertMany([
                { name: "Basic", price: 5, employeeLimit: 5, features: ["Asset Tracking", "Employee Management", "Basic Support"] },
                { name: "Standard", price: 10, employeeLimit: 10, features: ["All Basic features", "Advanced Analytics", "Priority Support"] },
                { name: "Premium", price: 15, employeeLimit: 20, features: ["All Standard features", "Custom Branding", "24/7 Support"] }
            ]);
        }
        packagesSeeded = true;
    }
}

// Helpers
const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

const requireDB = asyncHandler(async (req, res, next) => {
    try {
        await ensureDbConnected();
        next();
    } catch (error) {
        console.error("Database connection error:", error.message);
        res.status(503).send({
            message: "Database unavailable. Please try again later.",
            status: "DB_ERROR"
        });
    }
});

const parseObjectId = (id, label = "ID") => {
    if (!id || !ObjectId.isValid(id)) {
        const err = new Error(`Invalid ${label}`);
        err.statusCode = 400;
        throw err;
    }
    return new ObjectId(id);
};

// Verify Custom Session JWT
const verifyJWT = (req, res, next) => {
    if (!process.env.JWT_SECRET) {
        console.error("Critical: JWT_SECRET is not set.");
        return res.status(503).send({ message: "Server authentication is not configured." });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).send({ message: "Unauthorized" });

    const token = authHeader.split(" ")[1];
    if (!token) return res.status(401).send({ message: "Unauthorized" });

    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
        if (err) return res.status(403).send({ message: "Forbidden" });
        req.decoded = decoded;
        next();
    });
};

// Verify Firebase ID Token
const verifyFirebaseToken = async (req, res, next) => {
    if (!firebaseAdminReady) {
        console.error("Firebase Admin not ready:", firebaseInitError);
        return res.status(503).send({ message: "Auth service unavailable: Firebase Admin not initialized." });
    }

    const { token } = req.body;
    if (!token) return res.status(401).send({ message: "Unauthorized: No token provided" });

    try {
        const decodedToken = await admin.auth().verifyIdToken(token);
        req.firebaseUser = decodedToken;
        next();
    } catch (error) {
        console.error("Firebase token verification failed:", error.code || error.message);
        res.status(403).send({ message: "Forbidden: Invalid Token" });
    }
};

// Role Guard
const requireRole = (...roles) => {
    return asyncHandler(async (req, res, next) => {
        const user = await usersCollection.findOne({ email: req.decoded.email });
        if (!user || !roles.includes(user.role)) {
            return res.status(403).send({ message: "Access denied" });
        }
        req.dbUser = user;
        next();
    });
};

/* ======================
   ROUTES
====================== */

app.get("/", (req, res) => {
    res.send({
        message: "AssetVerse Server is running!",
        status: "OK",
        firebaseAdmin: firebaseAdminReady ? "initialized" : "not_initialized"
    });
});

app.post("/jwt", verifyFirebaseToken, requireDB, asyncHandler(async (req, res) => {
    if (!process.env.JWT_SECRET) {
        return res.status(503).send({ message: "Server authentication is not configured." });
    }

    const email = req.firebaseUser.email;
    const user = await usersCollection.findOne({ email });
    const token = jwt.sign(
        {
            email: email,
            role: user?.role || "employee",
            name: user?.name || req.firebaseUser.name || "Employee"
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );
    res.send({ token });
}));

app.post("/users", requireDB, asyncHandler(async (req, res) => {
    const { email, name, role, companyName, companyLogo, dateOfBirth, photoURL } = req.body;
    if (!email) return res.status(400).send({ message: "Email is required" });

    const exists = await usersCollection.findOne({ email });
    if (exists) return res.status(200).send(exists);

    const user = {
        name, email, role: role || "employee",
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        profileImage: photoURL || "",
        createdAt: new Date(),
        ...(role === "hr" && {
            companyName: companyName || "",
            companyLogo: companyLogo || "",
            packageLimit: 5,
            currentEmployees: 0,
            subscription: "basic"
        })
    };
    const result = await usersCollection.insertOne(user);
    res.status(201).send({ ...user, _id: result.insertedId });
}));

app.get("/api/users/profile", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const user = await usersCollection.findOne({ email: req.decoded.email });
    res.send(user);
}));

// Assets
app.post("/api/assets", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    const quantity = parseInt(req.body.productQuantity, 10);
    if (Number.isNaN(quantity) || quantity < 0) {
        return res.status(400).send({ message: "Valid productQuantity is required" });
    }

    const asset = {
        ...req.body,
        productQuantity: quantity,
        companyName: req.body.companyName || req.dbUser?.companyName || "",
        hrEmail: req.decoded.email,
        dateAdded: new Date(),
        availableQuantity: quantity
    };
    const result = await assetsCollection.insertOne(asset);
    res.send(result);
}));

app.get("/api/assets", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const { email, role } = req.decoded;
    let query = role === "hr" ? { hrEmail: email } : {};
    if (req.query.hrEmail) query.hrEmail = req.query.hrEmail;
    if (req.query.search) query.productName = { $regex: req.query.search, $options: "i" };
    if (req.query.available === "true") query.availableQuantity = { $gt: 0 };
    const result = await assetsCollection.find(query).toArray();
    res.send(result);
}));

// Requests
app.post("/api/requests", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const { assetId, note, assetName, assetType, assetImage, companyName, hrEmail } = req.body;
    const { email, name } = req.decoded;
    const requester = await usersCollection.findOne({ email }, { projection: { name: 1 } });
    const newRequest = {
        assetId: parseObjectId(assetId, "assetId"),
        assetName, assetType, assetImage, companyName, hrEmail,
        requesterName: requester?.name || name || "Employee",
        requesterEmail: email,
        requestDate: new Date(),
        requestStatus: "pending",
        note
    };
    const result = await requestsCollection.insertOne(newRequest);
    res.send(result);
}));

app.get("/api/my-assets", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const query = { requesterEmail: req.decoded.email, requestStatus: "approved" };
    if (req.query.search) query.assetName = { $regex: req.query.search, $options: "i" };
    if (req.query.type) query.assetType = req.query.type;
    const result = await requestsCollection.find(query).toArray();
    res.send(result);
}));

app.get("/api/requests", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    let query = { hrEmail: req.decoded.email };
    if (req.query.search) {
        query.$or = [
            { requesterName: { $regex: req.query.search, $options: "i" } },
            { requesterEmail: { $regex: req.query.search, $options: "i" } }
        ];
    }
    const result = await requestsCollection.find(query).toArray();
    res.send(result);
}));

app.patch("/api/requests/:id", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    const query = { _id: parseObjectId(req.params.id, "request ID") };
    const { status } = req.body;
    const request = await requestsCollection.findOne(query);
    if (!request) return res.status(404).send({ message: "Request not found" });

    if (status === "approved") {
        const hrUser = req.dbUser || await usersCollection.findOne({ email: req.decoded.email });
        const affiliationsCount = await employeeAffiliationsCollection.countDocuments({ hrEmail: req.decoded.email });
        const isAffiliated = await employeeAffiliationsCollection.findOne({
            employeeEmail: request.requesterEmail,
            hrEmail: request.hrEmail
        });
        if (!isAffiliated && affiliationsCount >= hrUser.packageLimit) {
            return res.status(400).send({ message: "Package Limit Reached." });
        }
    }

    const result = await requestsCollection.updateOne(query, {
        $set: { requestStatus: status, approvalDate: new Date() }
    });

    if (status === "approved" && result.modifiedCount > 0) {
        await assetsCollection.updateOne({ _id: request.assetId }, { $inc: { availableQuantity: -1 } });
        const affiliation = await employeeAffiliationsCollection.findOne({
            employeeEmail: request.requesterEmail,
            hrEmail: request.hrEmail
        });
        if (!affiliation) {
            await employeeAffiliationsCollection.insertOne({
                employeeEmail: request.requesterEmail,
                employeeName: request.requesterName,
                hrEmail: request.hrEmail,
                companyName: request.companyName,
                affiliationDate: new Date(),
                status: "active"
            });
            // Update HR's employee count
            await usersCollection.updateOne(
                { email: request.hrEmail },
                { $inc: { currentEmployees: 1 } }
            );
        }
    }
    res.send(result);
}));

app.patch("/api/return-asset/:id", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const query = { _id: parseObjectId(req.params.id, "request ID") };
    const result = await requestsCollection.updateOne(query, { $set: { requestStatus: "returned" } });
    if (result.modifiedCount > 0) {
        const request = await requestsCollection.findOne(query);
        if (request) {
            await assetsCollection.updateOne({ _id: request.assetId }, { $inc: { availableQuantity: 1 } });
        }
    }
    res.send(result);
}));

app.get("/api/my-team", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    const myAffiliations = await employeeAffiliationsCollection.find({ employeeEmail: req.decoded.email }).toArray();
    if (myAffiliations.length === 0) return res.send([]);
    const hrEmails = [...new Set(myAffiliations.map((a) => a.hrEmail))];
    const teamAffiliations = await employeeAffiliationsCollection.find({ hrEmail: { $in: hrEmails } }).toArray();
    const teamEmails = teamAffiliations.map((a) => a.employeeEmail);
    const teamUsers = await usersCollection
        .find({ email: { $in: teamEmails } })
        .project({ name: 1, email: 1, profileImage: 1, dateOfBirth: 1, role: 1 })
        .toArray();
    res.send(teamUsers);
}));

app.get("/api/hr/employees", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    const affiliations = await employeeAffiliationsCollection.find({ hrEmail: req.decoded.email }).toArray();
    const employees = await usersCollection
        .find({ email: { $in: affiliations.map((a) => a.employeeEmail) } })
        .project({ name: 1, email: 1, profileImage: 1, dateOfBirth: 1 })
        .toArray();
    const result = await Promise.all(employees.map(async (emp) => {
        const assetCount = await requestsCollection.countDocuments({
            requesterEmail: emp.email,
            hrEmail: req.decoded.email,
            requestStatus: "approved"
        });
        const affiliation = affiliations.find((a) => a.employeeEmail === emp.email);
        return { ...emp, assetCount, affiliationId: affiliation?._id || null };
    }));
    res.send(result);
}));

app.delete("/api/hr/employees/:id", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    const userToRemove = await usersCollection.findOne({ _id: parseObjectId(req.params.id, "employee ID") });
    if (!userToRemove) return res.status(404).send({ message: "User not found" });

    const deleteResult = await employeeAffiliationsCollection.deleteOne({
        employeeEmail: userToRemove.email,
        hrEmail: req.decoded.email
    });

    if (deleteResult.deletedCount > 0) {
        // Update HR's employee count
        await usersCollection.updateOne(
            { email: req.decoded.email },
            { $inc: { currentEmployees: -1 } }
        );
    }

    const requests = await requestsCollection.find({
        requesterEmail: userToRemove.email,
        hrEmail: req.decoded.email,
        requestStatus: "approved"
    }).toArray();
    for (const r of requests) {
        await assetsCollection.updateOne({ _id: r.assetId }, { $inc: { availableQuantity: 1 } });
        await requestsCollection.updateOne({ _id: r._id }, { $set: { requestStatus: "returned" } });
    }
    res.send(deleteResult);
}));

app.get("/api/packages", requireDB, asyncHandler(async (req, res) => {
    const result = await packagesCollection.find().toArray();
    res.send(result);
}));

app.post("/create-checkout-session", verifyJWT, requireDB, requireRole("hr"), asyncHandler(async (req, res) => {
    if (!stripe) return res.status(503).send({ message: "Stripe is not configured." });

    const packageId = req.body.packageId;
    const targetPackage = await packagesCollection.findOne({ _id: parseObjectId(packageId, "packageId") });
    if (!targetPackage) return res.status(404).send({ message: "Package not found" });

    const origin = req.headers.origin || process.env.CLIENT_URL || "http://localhost:5173";

    const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        customer_email: req.decoded.email,
        line_items: [{
            price_data: {
                currency: "usd",
                product_data: {
                    name: `AssetVerse ${targetPackage.name} Package`,
                    description: `Limit: ${targetPackage.employeeLimit} Employees`
                },
                unit_amount: targetPackage.price * 100,
            },
            quantity: 1,
        }],
        mode: "payment",
        metadata: {
            packageId: packageId,
            userEmail: req.decoded.email
        },
        success_url: `${origin}/hr/upgrade?success=true&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/hr/upgrade?canceled=true`,
    });
    res.send({ url: session.url });
}));

app.post("/api/payments/verify", verifyJWT, requireDB, asyncHandler(async (req, res) => {
    if (!stripe) return res.status(503).send({ message: "Stripe is not configured." });

    const { session_id } = req.body;
    if (!session_id) return res.status(400).send({ message: "No session ID provided" });

    const session = await stripe.checkout.sessions.retrieve(session_id);

    if (session.payment_status === "paid") {
        const { packageId, userEmail } = session.metadata;
        const targetPackage = await packagesCollection.findOne({ _id: parseObjectId(packageId, "packageId") });

        if (!targetPackage) return res.status(404).send({ message: "Package not found" });

        // Update User Subscription and Limit
        await usersCollection.updateOne(
            { email: userEmail },
            {
                $set: {
                    packageLimit: targetPackage.employeeLimit,
                    subscription: targetPackage.name.toLowerCase()
                }
            }
        );

        // Log Payment
        await paymentsCollection.insertOne({
            userEmail,
            packageId: parseObjectId(packageId, "packageId"),
            packageName: targetPackage.name,
            amount: targetPackage.price,
            stripeSessionId: session_id,
            date: new Date()
        });

        res.send({
            success: true,
            message: "Payment verified and account upgraded",
            package: targetPackage
        });
    } else {
        res.status(400).send({ message: "Payment not completed" });
    }
}));

// 404 Handler
app.use((req, res) => {
    res.status(404).send({ message: "Route not found" });
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error("Unhandled Server Error:", err.message);
    const status = err.statusCode || 500;
    res.status(status).send({
        message: status >= 500 ? "Internal Server Error" : err.message
    });
});

// Start local server only outside Vercel serverless
if (!process.env.VERCEL) {
    ensureDbConnected()
        .then(() => console.log("Connected to MongoDB."))
        .catch((err) => console.error("Initial DB connect warning:", err.message));

    app.listen(port, () => console.log(`Server running on ${port}`));
}

module.exports = app;
